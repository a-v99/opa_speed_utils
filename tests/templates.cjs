"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { worker, page, save, source, clone } = require("./helpers/templates.cjs");
const context = vm.createContext({ console }); vm.runInContext(source("templates/core.js"), context);
const c = context.SpeedTemplates;
const messages = (w) => w.send({ type: "ST_STATE" });
async function content(w, options) { const p = page(w, options); p.run("templates/editor.js"); p.run("templates/content.js"); await p.settle(); return p; }

test("templates preserve multiline plaintext and normalize commands without a 20-item ceiling", async () => {
  const w = worker(); const text = "  Olá!\n\nEnvie o XML.\nObrigado.  \n";
  const item = await save(w, " .SAUDAÇÃO ", text, "Solicitar XML"); assert.equal(item.command, ".saudação"); assert.equal(item.text, text);
  for (let n = 0; n < 35; n++) await save(w, ".comando" + String(n).padStart(3, "0"));
  assert.equal((await messages(w)).state.items.length, 36);
  assert.throws(() => c.input({ name: "A", command: "sem-ponto", text: "Texto" }), /Comece|Use/);
  assert.throws(() => c.input({ name: "A", command: ".nome com espaço", text: "Texto" }), /Use/);
  assert.throws(() => c.input({ name: "A", command: ".ok", text: "   " }), /texto/i);
});
test("prefix conflicts are blocked in both directions, including case, disabled commands and edits", async () => {
  const w = worker(); const nf = await save(w, ".NF", "Nota"); const other = await save(w, ".outra", "Outra");
  for (const command of [".nfcom", ".nf_extra", ".n", ".NF", ".nfe"]) {
    const result = await w.send({ type: "ST_SAVE", template: { name: "Conflito", command, text: "Bloquear" } }); assert.equal(result.ok, false, command); assert.match(result.error, /conflita/);
  }
  assert.equal((await w.send({ type: "ST_SAVE", id: other.id, expectedRevision: other.revision, template: { name: "Outro", command: ".nfcom", text: "Bloquear" } })).ok, false);
  await w.send({ type: "ST_SAVE", id: nf.id, expectedRevision: nf.revision, template: { ...nf, enabled: false } });
  assert.equal((await w.send({ type: "ST_SAVE", template: { name: "NFC", command: ".nfcom", text: "Bloquear" } })).ok, false);
  const reverse = worker(); await save(reverse, ".nfcom"); assert.equal((await reverse.send({ type: "ST_SAVE", template: { name: "NF", command: ".nf", text: "Bloquear" } })).ok, false);
});
test("stored slash commands and old backups use dots while slash typing stays literal", async () => {
  const w = worker({ [c.prefix + "old"]: { id: "old", name: "Encerramento", command: "/fim5", text: "Até logo!", enabled: true, revision: 2 } });
  assert.equal((await messages(w)).state.items[0].command, ".fim5");
  const backup = c.backup([{ name: "XML", command: "/xml", text: "Envie o XML.", enabled: true }]);
  const imported = await w.send({ type: "ST_IMPORT", backup });
  assert.equal(imported.state.items.find((item) => item.name === "XML").command, ".xml");
  const p = await content(w);
  try {
    const editor = p.document.getElementById("input_envio_msg");
    p.input("/fim5"); await p.settle(); assert.equal(editor.textContent, "/fim5");
    p.input(".fim5"); await p.settle(); assert.equal(editor.textContent, "Até logo!");
  } finally { p.close(); }
});
test("concurrent saves cannot create overlapping commands or overwrite unrelated edits", async () => {
  const w = worker();
  const result = await Promise.all([w.send({ type: "ST_SAVE", template: { name: "NF", command: ".nf", text: "NF" } }), w.send({ type: "ST_SAVE", template: { name: "NFCom", command: ".nfcom", text: "NFCom" } })]);
  assert.equal(result.filter((value) => value.ok).length, 1); assert.equal((await messages(w)).state.items.length, 1);
  const first = (await messages(w)).state.items[0];
  const edit = await w.send({ type: "ST_SAVE", id: first.id, expectedRevision: first.revision, template: { ...first, text: "Versão nova" } }); assert.equal(edit.ok, true);
  const stale = await w.send({ type: "ST_SAVE", id: first.id, expectedRevision: first.revision, template: { ...first, text: "Versão antiga" } }); assert.equal(stale.ok, false);
  assert.equal((await messages(w)).state.items[0].text, "Versão nova");
});
test("imports skip prefix conflicts and duplicates, preserve existing records and round-trip plaintext", async () => {
  const w = worker(); await save(w, ".nf", "Preservar");
  const backup = c.backup([{ name: "Conflito", command: ".nfcom", text: "Não substituir", enabled: true }, { name: "XML", command: ".xml", text: "Linha 1\n\nLinha 3", enabled: true },
    { name: "Repetido", command: ".xml", text: "Não substituir", enabled: true }, { name: "Também conflito", command: ".x", text: "Ignorar", enabled: true }]);
  const result = await w.send({ type: "ST_IMPORT", backup: clone(backup) }); assert.equal(result.ok, true); assert.equal(result.added, 1); assert.equal(result.skipped, 3);
  assert.equal(result.state.items.find((item) => item.command === ".nf").text, "Preservar");
  const second = worker(); const exported = c.backup(result.state.items); const imported = await second.send({ type: "ST_IMPORT", backup: clone(exported) });
  assert.equal(imported.added, 2); assert.equal(imported.state.items.find((item) => item.command === ".xml").text, "Linha 1\n\nLinha 3");
  const invalid = clone(backup); invalid.templates.push({ name: "Inválido", command: "errado", text: "Não gravar" });
  const before = JSON.stringify(w.values); assert.equal((await w.send({ type: "ST_IMPORT", backup: invalid })).ok, false); assert.equal(JSON.stringify(w.values), before);
});
test("foreign contexts cannot edit templates and quota failure preserves saved data", async () => {
  const w = worker(); const item = await save(w, ".seguro", "Original"); const before = JSON.stringify(w.values);
  for (const sender of [{ id: "foreign", url: "chrome-extension://templates-test/options.html" }, { id: "templates-test", url: "https://suporte.ixcsoft.com.br/atendente", tab: { id: 1 }, frameId: 0 }, { id: "templates-test", url: "https://other.example/form", tab: { id: 2 }, frameId: 1 }]) {
    assert.equal((await w.send({ type: "ST_SAVE", template: { name: "Bloquear", command: ".externo", text: "Nada" } }, sender)).ok, false);
  }
  w.rejectWrites(true); const result = await w.send({ type: "ST_SAVE", id: item.id, expectedRevision: 1, template: { ...item, text: "Falhar" } });
  assert.equal(result.ok, false); assert.match(result.error, /armazenamento/); assert.equal(JSON.stringify(w.values), before);
});
test("automatic expansion replaces only the command, retaining the prefix, suffix and multiline text", async () => {
  const w = worker(); await save(w, ".xml", "Olá!\n\nEnvie o XML."); const p = await content(w);
  try {
    p.input("Antes .xml depois", { at: "Antes .xml".length }); await p.settle();
    const editor = p.document.getElementById("input_envio_msg"); assert.equal(p.window.SpeedTemplatesEditor.model(editor).text, "Antes Olá!\n\nEnvie o XML. depois");
    assert.equal(p.document.getElementById("message_agent_smith_v2").value, "");
  } finally { p.close(); }
});
test("commands after line breaks and across inline formatting expand without destroying the draft", async () => {
  const w = worker(); await save(w, ".xml", "Solicitar XML"); const p = await content(w);
  try {
    const editor = p.document.getElementById("input_envio_msg"); editor.innerHTML = '<b>Rascunho</b><div><span>.x</span><i>ml</i></div><div>Depois</div>';
    p.caret(editor.querySelector("i").firstChild, 2); editor.dispatchEvent(new p.window.InputEvent("input", { bubbles: true, inputType: "insertText", data: "l" })); await p.settle();
    assert.ok(editor.querySelector("b")); assert.match(p.window.SpeedTemplatesEditor.model(editor).text, /^Rascunho\nSolicitar XML\nDepois/);
  } finally { p.close(); }
});
test("template markup stays inert and commands are not recursively expanded", async () => {
  const w = worker(); await save(w, ".html", '<img src=x onerror="alert(1)">\n.b'); await save(w, ".b", "Não expandir automaticamente"); const p = await content(w);
  try { p.input(".html"); await p.settle(); const editor = p.document.getElementById("input_envio_msg"); assert.equal(editor.querySelector("img"), null); assert.match(editor.textContent, /<img/); assert.match(p.window.SpeedTemplatesEditor.model(editor).text, /\n\.b$/); }
  finally { p.close(); }
});
test("URLs, word fragments, selection ranges, paste and history changes do not auto-expand", async () => {
  const w = worker(); await save(w, ".xml", "Expandido"); const p = await content(w);
  try {
    const editor = p.document.getElementById("input_envio_msg");
    for (const value of ["https://exemplo.xml", "pasta.xml", "..xml", "/xml", ".xmlzinho"]) { p.input(value); await p.settle(); assert.equal(editor.textContent, value); }
    p.input(".xml", { type: "insertFromPaste" }); await p.settle(); assert.equal(editor.textContent, ".xml");
    p.input(".xml", { type: "historyUndo" }); await p.settle(); assert.equal(editor.textContent, ".xml");
    p.input(".xmlzinho", { at: 4 }); await p.settle(); assert.equal(editor.textContent, ".xmlzinho");
  } finally { p.close(); }
});
test("delimiter mode confirms with Space, Tab or Enter and never triggers the native send handler", async () => {
  const w = worker(); await save(w, ".xml", "Mensagem pronta"); await w.send({ type: "ST_SETTINGS", settings: { trigger: "delimiter" } }); const p = await content(w);
  try {
    let sent = 0; p.document.addEventListener("keydown", (event) => { if (event.key === "Enter") sent++; });
    for (const key of [" ", "Tab", "Enter"]) {
      p.input(".xml"); await p.settle(); assert.equal(p.document.getElementById("input_envio_msg").textContent, ".xml");
      const event = p.key(key); assert.equal(event.defaultPrevented, true); assert.equal(p.document.getElementById("input_envio_msg").textContent, "Mensagem pronta");
    }
    assert.equal(sent, 0);
  } finally { p.close(); }
});
test("commands expand in compatible fields on Opa and other HTTP and HTTPS sites", async () => {
  const w = worker(); await save(w, ".xml", "Mensagem"); const p = await content(w);
  try {
    for (const id of ["message_agent_smith_v2", "notes", "search"]) { const target = p.document.getElementById(id); p.input(".xml", { target }); await p.settle(); assert.equal(target.value, "Mensagem"); }
    for (const url of ["https://other.example/form", "http://intranet.test/form"]) {
      const other = await content(w, { url, html: '<textarea id="message"></textarea><div id="compose" contenteditable=""></div><input id="subject"><input id="query" type="search"><input id="url" type="url"><input id="tel" type="tel"><input id="password" type="password">' });
      try {
        for (const target of other.document.querySelectorAll("textarea, input, [contenteditable]")) {
          other.input("Antes .xml depois", { target, at: 10 }); await other.settle();
          assert.equal(target.matches("textarea,input") ? target.value : target.textContent, "Antes Mensagem depois", url + " " + target.id);
        }
      } finally { other.close(); }
    }
  } finally { p.close(); }
});
test("disabled, read-only, hidden, inert and noneditable controls do not receive templates", async () => {
  const w = worker(); await save(w, ".xml", "Mensagem");
  const p = await content(w, { url: "https://forms.example/", html: '<input id="email" type="email" readonly><input id="checkbox" type="checkbox"><input id="file" type="file"><input id="range" type="range"><input id="readonly" readonly><textarea id="disabled" disabled></textarea><fieldset disabled><input id="fieldset"></fieldset><textarea id="hidden" hidden></textarea><div inert><textarea id="inert"></textarea></div><div aria-readonly="true"><textarea id="aria"></textarea></div><textarea id="visibility" style="visibility:hidden"></textarea><div id="protected" contenteditable="false">.xml</div>' });
  try {
    for (const target of p.document.querySelectorAll("input, textarea, #protected")) {
      assert.equal(p.window.SpeedTemplatesEditor.editorFor(target), null, target.id);
    }
  } finally { p.close(); }
});
test("email fields fill a standalone shortcut and notify controlled forms", async () => {
  const w = worker();
  const address = "contato@example.com";
  await save(w, ".meuemail", address);
  const p = await content(w, { url: "https://forms.example/", html: '<input id="email" type="email" placeholder="E-mail" aria-label="E-mail" name="username" autocomplete="username">' });
  try {
    const target = p.document.getElementById("email");
    const native = Object.getOwnPropertyDescriptor(p.window.HTMLInputElement.prototype, "value");
    let tracked = "";
    const replacements = [];
    Object.defineProperty(target, "value", {
      get() { return native.get.call(this); },
      set(value) { tracked = value; native.set.call(this, value); }
    });
    target.addEventListener("input", () => {
      if (target.value !== tracked) { tracked = target.value; replacements.push(tracked); }
    });
    p.input(".meuemail", { target });
    await p.settle();
    assert.equal(target.type, "email");
    assert.equal(target.value, address);
    assert.equal(target.validity.typeMismatch, false);
    assert.deepEqual(replacements, [address]);

    const previous = "outro@example.com .meuemail";
    p.input(previous, { target });
    await p.settle();
    assert.equal(target.value, previous);

    await w.send({ type: "ST_SETTINGS", settings: { trigger: "delimiter" } });
    p.input(".meuemail", { target });
    await p.settle();
    assert.equal(target.value, ".meuemail");
    assert.equal(p.key("Tab", { target }).defaultPrevented, true);
    assert.equal(target.value, address);
    assert.deepEqual(replacements, [address, address]);
  } finally { p.close(); }
});
test("fields without selection offsets keep their value when the browser rejects the replacement", async () => {
  const w = worker();
  await save(w, ".12", "123");
  await save(w, ".13", "Texto");
  const p = await content(w, { html: '<input id="amount" type="number" step="any">' });
  try {
    const target = p.document.getElementById("amount");
    p.input(".12", { target });
    await p.settle();
    assert.equal(target.value, "123");
    p.input(".13", { target });
    await p.settle();
    assert.equal(target.value, ".13");
  } finally { p.close(); }
});
test("inherited rich editing roots work while noneditable islands remain untouched", async () => {
  const w = worker(); await save(w, ".xml", "Mensagem");
  const p = await content(w, { url: "https://mail.example/", html: '<div id="compose" contenteditable="true"><p><span>.x</span><b>ml</b></p><span contenteditable="false" id="locked">.xml</span></div><div id="plain" contenteditable="plaintext-only"></div>' });
  try {
    const editor = p.document.getElementById("compose"); const bold = editor.querySelector("b");
    assert.equal(p.window.SpeedTemplatesEditor.editorFor(bold), editor);
    assert.equal(p.window.SpeedTemplatesEditor.editorFor(p.document.getElementById("locked")), null);
    p.caret(bold.firstChild, 2); editor.dispatchEvent(new p.window.InputEvent("input", { bubbles: true, inputType: "insertText" })); await p.settle();
    assert.match(p.window.SpeedTemplatesEditor.model(editor).text, /^Mensagem\n\.xml/);
    assert.equal(p.document.getElementById("locked").textContent, ".xml");
    const plain = p.document.getElementById("plain"); p.input(".xml", { target: plain }); await p.settle(); assert.equal(plain.textContent, "Mensagem");
  } finally { p.close(); }
});
test("single-line fields separate lines with spaces and notify controlled form listeners", async () => {
  const w = worker(); await save(w, ".xml", "Linha 1\nLinha 2");
  const p = await content(w, { url: "https://forms.example/", html: '<input id="subject">' });
  try {
    const target = p.document.getElementById("subject"); let state = "";
    // Simulate a controlled input's value tracker: native editing must bypass its own setter.
    const native = Object.getOwnPropertyDescriptor(p.window.HTMLInputElement.prototype, "value"); let tracker = "";
    Object.defineProperty(target, "value", { configurable: true, get() { return native.get.call(this); }, set(value) { tracker = value; native.set.call(this, value); } });
    target.addEventListener("input", () => { if (target.value !== tracker) { state = target.value; tracker = state; } });
    p.input("Antes .xml depois", { target, at: 10 }); await p.settle();
    assert.equal(target.value, "Antes Linha 1 Linha 2 depois"); assert.equal(state, target.value);
  } finally { p.close(); }
});
test("delegated events reach dynamically added text fields in open shadow roots", async () => {
  const w = worker(); await save(w, ".xml", "Mensagem"); const p = await content(w, { url: "https://components.example/", html: '<div id="host"></div>' });
  try {
    const root = p.document.getElementById("host").attachShadow({ mode: "open" }); const target = p.document.createElement("textarea"); root.append(target);
    p.input("Antes .xml", { target }); await p.settle(); assert.equal(target.value, "Antes Mensagem");
    await w.send({ type: "ST_SETTINGS", settings: { trigger: "delimiter" } });
    p.input(".xml", { target }); await p.settle(); assert.equal(target.value, ".xml");
    const key = p.key("Tab", { target }); assert.equal(key.defaultPrevented, true); assert.equal(target.value, "Mensagem");
    p.document.getElementById("host").setAttribute("inert", ""); p.input(".xml", { target }); await p.settle(); assert.equal(target.value, ".xml");
  } finally { p.close(); }
});
test("textarea editors preserve text around the caret and insertion notifies the application", async () => {
  const w = worker(); await save(w, ".xml", "Linha 1\nLinha 2"); const p = await content(w, { html: '<textarea id="input_envio_msg"></textarea>' });
  try {
    const editor = p.document.getElementById("input_envio_msg"); let replacement = 0; editor.addEventListener("input", (event) => { if (event.inputType === "insertReplacementText") replacement++; });
    p.input("Antes .xml depois", { at: 10 }); await p.settle(); assert.equal(editor.value, "Antes Linha 1\nLinha 2 depois"); assert.equal(replacement, 1);
  } finally { p.close(); }
});
test("composition waits for completion and replacing the active editor cancels pending expansion", async () => {
  const w = worker(); await save(w, ".ação", "Ação pronta"); const p = await content(w);
  try {
    let editor = p.document.getElementById("input_envio_msg"); editor.dispatchEvent(new p.window.CompositionEvent("compositionstart", { bubbles: true }));
    p.input(".ação", { composing: true }); await p.settle(); assert.equal(editor.textContent, ".ação");
    editor.dispatchEvent(new p.window.CompositionEvent("compositionend", { bubbles: true })); await p.settle(); assert.equal(editor.textContent, "Ação pronta");
    p.input(".ação"); const next = editor.cloneNode(false); next.textContent = "Rascunho de outro atendimento"; editor.replaceWith(next); next.focus(); await p.settle(); assert.equal(next.textContent, "Rascunho de outro atendimento");
  } finally { p.close(); }
});
test("changes to templates and activation reach tabs on different sites without reinjection", async () => {
  const w = worker(); const item = await save(w, ".xml", "Original"); const a = await content(w); const b = await content(w, { url: "https://other.example/form" });
  try {
    await w.send({ type: "ST_SAVE", id: item.id, expectedRevision: 1, template: { ...item, text: "Atualizado" } });
    for (const p of [a, b]) { p.input(".xml"); await p.settle(); assert.equal(p.document.getElementById("input_envio_msg").textContent, "Atualizado"); }
    await w.send({ type: "ST_SETTINGS", settings: { enabled: false } }); a.input(".xml"); await a.settle(); assert.equal(a.document.getElementById("input_envio_msg").textContent, ".xml");
    await w.send({ type: "ST_SETTINGS", settings: { enabled: true } }); a.run("templates/content.js"); a.input(".xml"); await a.settle(); assert.equal(a.document.getElementById("input_envio_msg").textContent, "Atualizado");
  } finally { a.close(); b.close(); }
});
test("options select and edit messages, block prefix conflicts and preserve drafts on section switches", async () => {
  const w = worker(); await save(w, ".nf", "Nota fiscal", "Nota"); const p = page(w, { file: "options.html" });
  try {
    p.run("options-tabs.js"); p.run("templates/options.js"); await p.settle();
    assert.equal(p.document.getElementById("templates-name").value, "Nota"); assert.equal(p.document.getElementById("templates-text").value, "Nota fiscal");
    p.document.getElementById("templates-new").click();
    for (const [name, value] of [["name", "NFCom"], ["command", ".nfcom"], ["text", "Não salvar"]]) { const field = p.document.getElementById("templates-" + name); field.value = value; field.dispatchEvent(new p.window.Event("input", { bubbles: true })); }
    p.document.getElementById("templates-form").dispatchEvent(new p.window.Event("submit", { cancelable: true, bubbles: true })); await p.settle();
    assert.match(p.document.getElementById("templates-status").textContent, /conflita/); assert.equal((await messages(w)).state.items.length, 1);
    p.document.getElementById("options-tab-fila").click(); p.document.getElementById("options-tab-mensagens").click(); assert.equal(p.document.getElementById("templates-text").value, "Não salvar");
    p.document.getElementById("templates-command").value = ".xml"; p.document.getElementById("templates-command").dispatchEvent(new p.window.Event("input", { bubbles: true }));
    p.document.getElementById("templates-form").dispatchEvent(new p.window.Event("submit", { cancelable: true, bubbles: true })); await p.settle(35);
    assert.equal((await messages(w)).state.items.length, 2); assert.equal(p.document.getElementById("templates-delete").disabled, false);
  } finally { p.close(); }
});
test("options keep a stale draft rather than overwrite a template edited in another window", async () => {
  const w = worker(); const item = await save(w, ".xml", "Original"); const p = page(w, { file: "options.html" });
  try {
    p.run("templates/options.js"); await p.settle(); const text = p.document.getElementById("templates-text"); text.value = "Rascunho local"; text.dispatchEvent(new p.window.Event("input", { bubbles: true }));
    await w.send({ type: "ST_SAVE", id: item.id, expectedRevision: 1, template: { ...item, text: "Edição remota" } }); await p.settle(); assert.equal(text.value, "Rascunho local");
    p.document.getElementById("templates-form").dispatchEvent(new p.window.Event("submit", { cancelable: true, bubbles: true })); await p.settle(); assert.match(p.document.getElementById("templates-status").textContent, /outra aba/);
    assert.equal((await messages(w)).state.items[0].text, "Edição remota"); p.document.getElementById("templates-reset").click(); assert.equal(text.value, "Edição remota");
  } finally { p.close(); }
});

test("duplicating requires an independent command and deletion happens only after confirmation", async () => {
  const w = worker(); await save(w, ".xml", "Texto original", "Solicitar XML"); const p = page(w, { file: "options.html" });
  try {
    p.run("templates/options.js"); await p.settle(); p.document.getElementById("templates-duplicate").click();
    assert.equal(p.document.getElementById("templates-command").value, ""); assert.equal(p.document.getElementById("templates-text").value, "Texto original");
    const command = p.document.getElementById("templates-command"); command.value = ".comprovante"; command.dispatchEvent(new p.window.Event("input", { bubbles: true }));
    p.document.getElementById("templates-form").dispatchEvent(new p.window.Event("submit", { cancelable: true, bubbles: true })); await p.settle(35); assert.equal((await messages(w)).state.items.length, 2);
    p.document.getElementById("templates-delete").click(); assert.equal(p.document.getElementById("templates-delete-confirm").hidden, false); assert.equal((await messages(w)).state.items.length, 2);
    p.document.getElementById("templates-delete-cancel").click(); assert.equal(p.document.getElementById("templates-delete-confirm").hidden, true);
    p.document.getElementById("templates-delete").click(); p.document.getElementById("templates-delete-yes").click(); await p.settle(35); assert.equal((await messages(w)).state.items.length, 1);
  } finally { p.close(); }
});
test("disabled templates reserve their command but do not expand", async () => {
  const w = worker(); const item = await save(w, ".xml", "Mensagem", "XML", false); const p = await content(w);
  try {
    p.input(".xml"); await p.settle(); assert.equal(p.document.getElementById("input_envio_msg").textContent, ".xml");
    await w.send({ type: "ST_SAVE", id: item.id, expectedRevision: 1, template: { ...item, enabled: true } });
    p.input(".xml"); await p.settle(); assert.equal(p.document.getElementById("input_envio_msg").textContent, "Mensagem");
    const saved = (await messages(w)).state.items[0]; await w.send({ type: "ST_DELETE", id: saved.id, expectedRevision: saved.revision });
    p.input(".xml"); await p.settle(); assert.equal(p.document.getElementById("input_envio_msg").textContent, ".xml");
  } finally { p.close(); }
});
test("noncollapsed selections and read-only or hidden message fields are left unchanged", async () => {
  const w = worker(); await save(w, ".xml", "Mensagem"); const p = await content(w);
  try {
    const editor = p.document.getElementById("input_envio_msg"); editor.textContent = ".xml"; editor.focus();
    const range = p.document.createRange(); range.selectNodeContents(editor); const selection = p.window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    editor.dispatchEvent(new p.window.InputEvent("input", { bubbles: true, inputType: "insertText" })); await p.settle(); assert.equal(editor.textContent, ".xml");
    editor.setAttribute("contenteditable", "false"); p.input(".xml"); await p.settle(); assert.equal(editor.textContent, ".xml");
    editor.setAttribute("contenteditable", "true"); editor.hidden = true; p.input(".xml"); await p.settle(); assert.equal(editor.textContent, ".xml");
  } finally { p.close(); }
});
test("the fourth popup tool previews and copies messages and opens its own options panel", async () => {
  const w = worker(); await save(w, ".xml", "Linha 1\nLinha 2", "Solicitar XML"); const p = page(w, { file: "popup.html" });
  try {
    let copied = ""; Object.defineProperty(p.window.navigator, "clipboard", { value: { writeText: async (value) => { copied = value; } } });
    p.run("utils-popup.js"); p.run("organization/core.js"); p.run("organization/popup.js"); p.run("templates/popup.js");
    p.document.getElementById("tab-mensagens").click(); await p.settle(); assert.equal(p.document.getElementById("templates-summary").hidden, false);
    p.document.querySelector(".template-quick-item").click(); assert.equal(p.document.getElementById("templates-quick-preview").textContent, "Linha 1\nLinha 2");
    p.document.getElementById("templates-quick-copy").click(); await p.settle(); assert.equal(copied, "Linha 1\nLinha 2");
    p.document.getElementById("templates-quick-manage").click(); await p.settle(); assert.equal(w.opened[0].url, "chrome-extension://templates-test/options.html#mensagens");
    p.document.getElementById("tab-queue").click(); await p.settle(); assert.equal(p.document.getElementById("templates-summary").hidden, true);
    p.document.getElementById("tab-mensagens").click(); await p.settle(); p.document.getElementById("tab-videos").click(); assert.equal(p.document.getElementById("templates-summary").hidden, true);
  } finally { p.close(); }
});
