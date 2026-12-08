"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "..");
const source = (name) => fs.readFileSync(path.join(root, name), "utf8");
const initialCatalog = JSON.parse(source("catalog.json"));
const stockCatalog = JSON.parse(source("catalog-estoque.json"));
const financeCatalog = JSON.parse(source("catalog-financeiro.json"));
const integrationsCatalog = JSON.parse(source("catalog-integracoes.json"));
const fiscalCount = initialCatalog.items.length;
const stockCount = stockCatalog.items.length;
const stockFolderId = "1G7AwwdQHdpPAewPY_gidjwbE3C-0lpCU";
const oldStockFolderId = "1Is02Ons_d8KJ4n_C7E48zHLUgoIu8jhp";
const financeCount = financeCatalog.items.length;
const integrationsCount = integrationsCatalog.items.length;
const legacyFinanceFolderId = "1XGAO6zAHm89SjydOFn5VucEI4msZIoYg";
const contractItems = financeCatalog.items.filter((item) => item.folderId === legacyFinanceFolderId);
const clone = (value) => JSON.parse(JSON.stringify(value));
const origin = "https://suporte.ixcsoft.com.br";
const opaPattern = `${origin}/*`;
const extensionId = "test-speedvideos";
const extensionBase = `chrome-extension://${extensionId}/`;
function eventHook() {
  const listeners = new Set();
  return { listeners, addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn),
    emit: (...args) => { for (const fn of [...listeners]) fn(...args); } };
}
function coreContext() {
  const context = vm.createContext({ URL, console }); vm.runInContext(source("core.js"), context);
  return context.SpeedVideosCore;
}
function workerHarness(initialStored = {}) {
  const stored = clone(initialStored);
  const allowed = new Set(JSON.parse(source("manifest.json")).host_permissions || []);
  const registered = new Map();
  const injections = [];
  const messages = [];
  const network = [];
  const permissionRequests = [];
  let permissionGranted = true;
  let folderResponse = { ok: false, url: "https://drive.google.com/embeddedfolderview", text: async () => "" };
  const folderResponses = new Map();
  const hooks = { messages: eventHook(), storage: eventHook() };
  const tabs = [ { id: 1, url: `${origin}/chat` }, { id: 2, url: `${origin}:8443/chat` },
    { id: 3, url: "https://other.example/chat" } ];
  const chrome = {
    runtime: { id: extensionId, getURL: (name) => extensionBase + name, onMessage: hooks.messages,
      onInstalled: eventHook(), onStartup: eventHook(), openOptionsPage: async () => {} },
    permissions: { request: (request) => {
      permissionRequests.push(clone(request));
      if (permissionGranted) request.origins.forEach((p) => allowed.add(p));
      return Promise.resolve(permissionGranted);
    }, contains: async ({ origins }) => origins.every((p) => allowed.has(p)),
      remove: async ({ origins }) => { origins.forEach((p) => allowed.delete(p)); return true; }, onRemoved: eventHook(), onAdded: eventHook() },
    storage: { local: { get: async (keys) => {
      if (keys == null) return clone(stored);
      const selected = typeof keys === "string" ? [keys] : keys;
      return Object.fromEntries(selected.filter((key) => key in stored).map((key) => [key, clone(stored[key])]));
    }, set: async (values) => {
      const changes = {};
      for (const [key, value] of Object.entries(values)) {
        changes[key] = { oldValue: stored[key], newValue: clone(value) }; stored[key] = clone(value);
      }
      hooks.storage.emit(changes, "local");
    }, remove: async (keys) => {
      const changes = {};
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        if (!Object.hasOwn(stored, key)) continue;
        changes[key] = { oldValue: stored[key] };
        delete stored[key];
      }
      hooks.storage.emit(changes, "local");
    } }, onChanged: hooks.storage },
    tabs: { query: async ({ url }) => tabs.filter((tab) => !url || url.startsWith(new URL(tab.url).protocol + "//" + new URL(tab.url).hostname + "/")),
      sendMessage: async (id, message) => { messages.push({ id, message }); return { ok: true }; } },
    scripting: { getRegisteredContentScripts: async () => [...registered.values()],
      unregisterContentScripts: async ({ ids }) => ids.forEach((id) => registered.delete(id)),
      registerContentScripts: async (scripts) => scripts.forEach((s) => registered.set(s.id, s)),
      executeScript: async (args) => { injections.push(args); return []; } }
  };
  const context = vm.createContext({ chrome, URL, AbortSignal, crypto: webcrypto, console, fetch: async (url, options) => {
    if (url === extensionBase + "catalog.json") return { json: async () => clone(initialCatalog) };
    if (url === extensionBase + "catalog-estoque.json") return { json: async () => clone(stockCatalog) };
    if (url === extensionBase + "catalog-financeiro.json") return { json: async () => clone(financeCatalog) };
    if (url === extensionBase + "catalog-integracoes.json") return { json: async () => clone(integrationsCatalog) };
    if (url === extensionBase + "view.css") return { text: async () => source("view.css") };
    network.push({ url, options }); return folderResponses.get(new URL(url).searchParams.get("id")) || folderResponse;
  } });
  context.importScripts = (name) => vm.runInContext(source(name), context);
  vm.runInContext(source("background.js"), context);
  async function send(message, senderUrl = extensionBase + "options.html", senderDetails = {}) {
    return new Promise((resolve, reject) => {
      let used = false;
      for (const fn of hooks.messages.listeners) {
        const result = fn(message, { id: extensionId, url: senderUrl, ...senderDetails }, (response) => { used = true; resolve(response); });
        if (result === true) used = true;
      }
      if (!used) reject(new Error("No message handler"));
    });
  }
  return { send, stored, allowed, registered, injections, messages, network, permissionRequests, storageChanges: hooks.storage, storageLocal: chrome.storage.local,
    lifecycle: async (name) => Promise.all([...chrome.runtime[name].listeners].map((fn) => fn({ reason: "update" }))),
    permissionEvent: async (name, origins) => Promise.all([...chrome.permissions[name].listeners].map((fn) => fn({ origins }))),
    setPermissionGranted: (value) => { permissionGranted = value; },
    setFolderResponse: (r, folderId) => { if (folderId) folderResponses.set(folderId, r); else folderResponse = r; } };
}
const fixture = `<div id="fixture-chat"><div class="message-sender">
  <div id="input_envio_msg" contenteditable="true"></div>
  <div class="message-sender-toolbar"><div class="message-sender-actions" data-group="first"><button>Arquivo</button></div>
  <div class="message-sender-actions" data-group="last"><button id="fixture-send">Enviar</button></div></div>
</div></div><textarea id="message_agent_smith_v2">Rascunho da IA</textarea>`;
function pageHarness(url = `${origin}/atendimento/1`, html = fixture) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { url, runScripts: "outside-only", pretendToBeVisual: true });
  const window = dom.window;
  let state = { catalog: clone(initialCatalog), catalogs: { fiscal: clone(initialCatalog), estoque: clone(stockCatalog), financeiro: clone(financeCatalog), integracoes: clone(integrationsCatalog) },
    activeArea: "fiscal", lastSyncByArea: {}, favorites: [], opaOrigin: origin,
    introduction: coreContext().defaultIntroduction, lastSync: null, css: source("view.css") };
  const runtimeMessages = eventHook();
  const storageChanges = eventHook();
  const requests = [];
  const remoteCatalogs = { fiscal: clone(initialCatalog), estoque: clone(stockCatalog), financeiro: clone(financeCatalog), integracoes: clone(integrationsCatalog) };
  const fetchFailures = new Map();
  const remoteHtml = new Map();
  const folderHtml = new Map();
  let permissionGranted = true;
  let activeUrl = `${origin}/atendimento/1`;
  window.chrome = {
    runtime: { id: extensionId, onMessage: runtimeMessages, sendMessage: async (message) => {
      requests.push(message);
      if (message.type === "SV_STATE") return { ok: true, state: clone(state) };
      if (message.type === "SV_REQUEST_DRIVE") return { ok: true, granted: permissionGranted };
      if (message.type === "SV_SET_ORIGIN") {
        const oldValue = state.opaOrigin; state.opaOrigin = message.origin;
        storageChanges.emit({ opaOrigin: { oldValue, newValue: message.origin } }, "local");
        return { ok: true, origin: message.origin };
      }
      if (message.type === "SV_SET_MESSAGE") {
        const oldValue = state.introduction; state.introduction = message.introduction;
        storageChanges.emit({ introduction: { oldValue, newValue: message.introduction } }, "local");
        return { ok: true, introduction: message.introduction };
      }
      if (message.type === "SV_SET_AREA") {
        state.activeArea = message.areaId; state.catalog = state.catalogs[message.areaId];
        return { ok: true, state: clone(state) };
      }
      if (message.type === "SV_FETCH_FOLDER") {
        const areaId = message.areaId || "fiscal";
        if (folderHtml.has(message.folderId)) {
          const value = folderHtml.get(message.folderId);
          return value instanceof Error ? { ok: false, error: value.message } : { ok: true, html: value, scanId: `mock-${areaId}` };
        }
        if (fetchFailures.has(areaId)) return { ok: false, error: fetchFailures.get(areaId) };
        if (remoteHtml.has(areaId)) return { ok: true, html: remoteHtml.get(areaId) };
        const catalog = remoteCatalogs[areaId];
        const wrapper = window.document.createElement("div"); wrapper.className = "flip-contents";
        for (const item of catalog.items) {
          const a = window.document.createElement("a"); a.href = item.url; a.textContent = item.originalFilename; wrapper.append(a);
        }
        return { ok: true, html: wrapper.outerHTML, scanId: `mock-${areaId}` };
      }
      if (message.type === "SV_SAVE_CATALOG") {
        state.catalogs[message.areaId] = message.catalog; state.catalog = state.catalogs[state.activeArea];
        return { ok: true, state: clone(state) };
      }
      if (message.type === "SV_FAVORITE") {
        state.favorites = state.favorites.includes(message.id) ? state.favorites.filter((id) => id !== message.id) : [...state.favorites, message.id];
        return { ok: true, favorites: [...state.favorites] };
      }
      return { ok: true };
    } },
    storage: { onChanged: storageChanges },
    tabs: { query: async () => [{ id: 1, url: activeUrl }], sendMessage: async (_, message) => { requests.push(message); return { ok: true }; } }
  };
  window.HTMLElement.prototype.getClientRects = function () {
    return this.id === "input_envio_msg" && !this.closest("[hidden]") ? [{ width: 300, height: 80 }] : [];
  };
  const run = (name) => vm.runInContext(source(name), dom.getInternalVMContext(), { filename: name });
  run("core.js"); run("view.js");
  const settle = () => new Promise((resolve) => window.setTimeout(resolve, 35));
  const send = (message) => {
    let response;
    runtimeMessages.emit(message, { id: extensionId }, (result) => { response = result; });
    return response;
  };
  return { window, document: window.document, run, settle, send, requests, runtimeMessages, storageChanges,
    setRemoteCatalog: (id, catalog) => { remoteCatalogs[id] = clone(catalog); },
    setFetchFailure: (id, error) => { fetchFailures.set(id, error); },
    setRemoteHtml: (id, html) => { remoteHtml.set(id, html); },
    setFolderHtml: (id, html) => { folderHtml.set(id, html); },
    setPermissionGranted: (value) => { permissionGranted = value; },
    setState: (next) => { state = next; }, setActiveUrl: (next) => { activeUrl = next; },
    close: () => { window.__opaSpeedUtilsTodo?.destroy(); window.__opaSpeedVideos?.destroy(); window.close(); } };
}
function readableText(node) {
  if (node.nodeType === 3) return node.textContent;
  if (node.nodeName === "BR") return "\n";
  return [...node.childNodes].map(readableText).join("");
}

test("manifest keeps Opa tools scoped and enables only templates across websites and frames", () => {
  const manifest = JSON.parse(source("manifest.json"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.host_permissions, [opaPattern]);
  assert.deepEqual(manifest.optional_host_permissions, ["https://drive.google.com/*"]);
  assert.equal(manifest.permissions.includes("activeTab"), false);
  assert.equal(manifest.name, "Opa! Speed Utils");
  assert.equal(manifest.version, "1.5.7");
  const observer = manifest.content_scripts.find((entry) => entry.js?.includes("externa/observe.js"));
  const bridge = manifest.content_scripts.find((entry) => entry.js?.includes("externa/bridge.js"));
  assert.deepEqual(observer.matches, [opaPattern]); assert.equal(observer.world, "MAIN"); assert.equal(observer.run_at, "document_start");
  assert.deepEqual(bridge.matches, [opaPattern]); assert.notEqual(bridge.world, "MAIN"); assert.equal(bridge.run_at, "document_start");
  const templates = manifest.content_scripts.find((entry) => entry.js?.includes("templates/content.js"));
  assert.deepEqual(templates.matches, ["http://*/*", "https://*/*"]);
  assert.equal(templates.all_frames, true); assert.equal(templates.match_about_blank, true);
  assert.ok(templates.js.every((name) => name.startsWith("templates/"))); assert.equal(templates.css, undefined);
  assert.equal(manifest.content_scripts.filter((entry) => entry.js.includes("templates/content.js")).length, 1);
  for (const entry of manifest.content_scripts) for (const name of [...entry.js, ...(entry.css || [])]) assert.ok(fs.existsSync(path.join(root, name)), name);
  for (const name of [manifest.background.service_worker, manifest.action.default_popup, manifest.options_page, "core.js", "view.js", "content.js", "catalog.json", "catalog-estoque.json", "catalog-financeiro.json", "catalog-integracoes.json", "view.css"]) {
    assert.ok(fs.existsSync(path.join(root, name)), name);
  }
  for (const name of ["popup.html", "options.html"]) {
    const document = new JSDOM(source(name)).window.document;
    assert.equal(document.querySelectorAll("script:not([src])").length, 0);
    for (const el of document.querySelectorAll("script[src],link[href]")) assert.ok(fs.existsSync(path.join(root, el.src ? el.getAttribute("src") : el.getAttribute("href"))));
    document.defaultView.close();
  }
});
test("all bundled fiscal links survive validation; duplicate and unsafe links are rejected", () => {
  const core = coreContext();
  const catalog = core.validateCatalog(initialCatalog);
  assert.equal(catalog.items.length, fiscalCount);
  for (let i = 0; i < fiscalCount; i++) assert.equal(catalog.items[i].url, initialCatalog.items[i].url);
  const duplicate = clone(initialCatalog); duplicate.items.push(duplicate.items[0]);
  assert.throws(() => core.validateCatalog(duplicate), /repetido/);
  for (const url of ["javascript:alert(1)", "https://example.com/file/d/xyz/view", "https://drive.google.com.evil.test/file/d/xyz/view", "https://user:pass@drive.google.com/file/d/xyz/view", "https://drive.google.com:8443/file/d/xyz/view"]) {
    assert.equal(core.itemFromFile("Vídeo.mp4", url), null);
  }
  assert.throws(() => core.validateCatalog({ items: [] }), /lista válida/);
});
test("search handles accents, multiple terms, aliases, topics and favorites", () => {
  const core = coreContext(); const items = core.validateCatalog(initialCatalog).items;
  const certificate = core.search(items, "CERTIFICADO A1");
  assert.ok(certificate.some((item) => /certificado A1/i.test(item.title)));
  assert.deepEqual(core.search(items, "relatorio query").map((i) => i.id), core.search(items, "RELATÓRIO QUERY").map((i) => i.id));
  assert.ok(core.search(items, "nfse").some((i) => /NFS-e Nacional/i.test(i.title)));
  assert.ok(core.search(items, "nfe").some((i) => /modelo \(55\)/i.test(i.topic)));
  const discount = core.search(items, "desconto nfcom");
  assert.ok(discount.some((item) => /colocar desconto/i.test(item.title)));
  const favorite = items[0];
  assert.equal(core.search(items, "", "", true, [favorite.id])[0].id, favorite.id);
  assert.equal(core.search(items, "", "", true, []).length, 0);
  assert.ok(core.search(items, "", "Query Builder").every((i) => i.topic === "Query Builder"));
  assert.equal(core.messageFor(favorite, false), favorite.url);
  assert.ok(core.messageFor(favorite, true).endsWith(favorite.title + " - " + favorite.url));
});
test("Opa configuration accepts paths but rejects credentials and non-web URLs", () => {
  const core = coreContext();
  assert.equal(core.normalizeOpaUrl(`${origin}/chat?x=1`), origin);
  assert.equal(core.originPattern(origin), opaPattern);
  for (const input of ["opa.example", "javascript:alert(1)", "https://user:secret@opa.example/"]) assert.throws(() => core.normalizeOpaUrl(input));
});
test("public-folder parser excludes subfolders and naming template; unreadable responses fail", () => {
  const page = pageHarness();
  try {
    const document = page.document; const container = document.createElement("div");
    for (const item of initialCatalog.items) {
      const a = document.createElement("a"); a.href = item.url; a.textContent = item.originalFilename; container.append(a);
    }
    const template = document.createElement("a"); template.href = "https://drive.google.com/file/d/template/view"; template.textContent = "✔ | Data | nomenclatura do conteúdo.mp4";
    const folder = document.createElement("a"); folder.href = "https://drive.google.com/drive/folders/revisar"; folder.textContent = "REVISAR";
    container.append(template, folder);
    const parsed = page.window.SpeedVideosCore.parsePublicFolder(container.innerHTML);
    assert.equal(parsed.items.length, fiscalCount);
    assert.throws(() => page.window.SpeedVideosCore.parsePublicFolder("<p>Faça login</p>"), /catálogo anterior/);
    if (process.env.SPEEDVIDEOS_FOLDER_HTML) {
      const actualHtml = fs.readFileSync(process.env.SPEEDVIDEOS_FOLDER_HTML, "utf8");
      const actual = page.window.SpeedVideosCore.parsePublicFolder(actualHtml);
      assert.equal(actual.items.length, fiscalCount);
      assert.deepEqual([...actual.items.map((i) => i.id)].sort(), initialCatalog.items.map((i) => i.id).sort());
    }
  } finally { page.close(); }
});
test("worker honors withheld Opa access and injects only the fixed exact origin", async () => {
  const worker = workerHarness();
  worker.allowed.delete(opaPattern);
  assert.equal((await worker.send({ type: "SV_STATE" })).state.catalog.items.length, fiscalCount);
  assert.equal((await worker.send({ type: "SV_SET_ORIGIN", origin })).ok, false);
  assert.equal(worker.stored.opaOrigin, undefined);
  worker.allowed.add(opaPattern);
  assert.equal((await worker.send({ type: "SV_SET_ORIGIN", origin })).ok, true);
  assert.equal(worker.registered.size, 1);
  assert.deepEqual(worker.injections.map((a) => a.target.tabId), [1]);
  assert.equal(worker.stored.opaOrigin, origin);
});
test("website context cannot change settings or update the catalog", async () => {
  const worker = workerHarness();
  for (const type of ["SV_SET_ORIGIN", "SV_SAVE_CATALOG", "SV_FETCH_FOLDER", "SV_SET_VIDEO_TITLE", "SV_RESET_VIDEO_TITLE"]) {
    assert.equal((await worker.send({ type, origin, catalog: initialCatalog }, `${origin}/chat`)).ok, false);
  }
  assert.deepEqual(worker.stored, {});
  assert.equal(worker.network.length, 0);
});
test("failed updates retain the catalog; requests omit Google account credentials", async () => {
  const worker = workerHarness();
  await worker.send({ type: "SV_SAVE_CATALOG", catalog: initialCatalog });
  const before = clone(worker.stored.catalogs.fiscal);
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER" })).ok, false);
  assert.equal(worker.network.length, 0);
  worker.allowed.add("https://drive.google.com/*");
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER" })).ok, false);
  assert.deepEqual(worker.stored.catalogs.fiscal, before);
  assert.equal(worker.network[0].options.credentials, "omit");
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", catalog: { items: [] } })).ok, false);
  assert.deepEqual(worker.stored.catalogs.fiscal, before);
});
test("favorite writes are serialized and disabling removes integration without removing a required permission", async () => {
  const worker = workerHarness();
  const ids = initialCatalog.items.slice(0, 2).map((i) => i.id);
  await Promise.all(ids.map((id) => worker.send({ type: "SV_FAVORITE", id })));
  assert.deepEqual([...worker.stored.favorites].sort(), ids.sort());
  worker.allowed.add(opaPattern);
  await worker.send({ type: "SV_SET_ORIGIN", origin });
  await worker.send({ type: "SV_SET_ORIGIN", origin: "" });
  assert.equal(worker.registered.size, 0);
  assert.equal(worker.allowed.has(opaPattern), true);
  assert.equal(worker.stored.opaOrigin, "");
  assert.ok(worker.messages.some((entry) => entry.message.type === "SV_DISABLE"));
});
test("fallback insertion preserves the draft and AI field, raises input, and never sends", async () => {
  const page = pageHarness();
  try {
    const editor = page.document.getElementById("input_envio_msg");
    editor.innerHTML = "Olá, <b>cliente</b>!";
    let inputCount = 0, sendCount = 0, enterCount = 0, inputText;
    editor.addEventListener("input", () => { inputCount++; inputText = editor.textContent; });
    page.document.getElementById("fixture-send").addEventListener("click", () => sendCount++);
    page.document.addEventListener("keydown", (e) => { if (e.key === "Enter") enterCount++; });
    page.run("content.js"); await page.settle();
    const host = page.document.getElementById("opa-speedvideos-trigger");
    assert.ok(host); assert.equal(host.parentElement.dataset.group, "first");
    const text = `Confira: Vídeo escolhido - ${initialCatalog.items[0].url}`;
    assert.equal(page.send({ type: "SV_INSERT", text }).ok, true);
    assert.equal(readableText(editor), "Olá, cliente! " + text);
    assert.equal(inputText, "Olá, cliente! " + text);
    assert.equal(editor.textContent, inputText);
    assert.equal(editor.querySelector("span,br,div"), null, "insertion must not add HTML formatting or line-break elements");
    assert.equal(editor.querySelector("b").textContent, "cliente");
    assert.equal(inputCount, 1); assert.equal(sendCount, 0); assert.equal(enterCount, 0);
    assert.equal(page.document.getElementById("message_agent_smith_v2").value, "Rascunho da IA");
    assert.equal(page.send({ type: "SV_INSERT", text: "" }).ok, false);
    assert.equal(page.send({ type: "SV_INSERT", text: "a".repeat(10001) }).ok, false);
  } finally { page.close(); }
});
test("videos mount on the new Opa composer and close when its ticket changes", async () => {
  const page = pageHarness(`${origin}/customer-service/in-progress`, `
    <main data-customer-service-id="ticket-a">
      <div data-tutorial="chat-input-field">
        <div id="modern-editor" contenteditable="true">Rascunho</div>
        <div id="modern-actions"><button data-tutorial="chat-input-attach">Anexar</button></div>
        <div><button data-tutorial="chat-input-send">Enviar</button></div>
      </div>
    </main>`);
  try {
    const editor = page.document.getElementById("modern-editor");
    editor.getClientRects = () => [{ width: 300, height: 32 }];
    const send = page.document.querySelector('[data-tutorial="chat-input-send"]');
    let sends = 0; send.addEventListener("click", () => sends++);
    page.run("layout.js"); page.run("content.js"); await page.settle();
    const trigger = page.document.getElementById("opa-speedvideos-trigger");
    assert.equal(trigger.parentElement.id, "modern-actions");
    trigger.shadowRoot.querySelector("button").click(); await page.settle();
    assert.ok(page.document.getElementById("opa-speedvideos-panel"));
    page.document.querySelector("[data-customer-service-id]").dataset.customerServiceId = "ticket-b";
    await page.settle();
    assert.equal(page.document.getElementById("opa-speedvideos-panel"), null);
    assert.equal(page.send({ type: "SV_INSERT", text: "Veja o vídeo" }).ok, true);
    assert.equal(editor.textContent, "Rascunho Veja o vídeo");
    assert.equal(sends, 0);
  } finally { page.close(); }
});
test("native editing inserts one plain-text line and produces only one input event", async () => {
  const page = pageHarness();
  try {
    const editor = page.document.getElementById("input_envio_msg");
    editor.innerHTML = "Olá, <b>cliente</b>!";
    let count = 0, inputText, sentText;
    const nativeCommands = [];
    editor.addEventListener("input", () => { count++; inputText = editor.textContent; });
    page.document.getElementById("fixture-send").addEventListener("click", () => { sentText = editor.textContent; });
    page.document.execCommand = (command, _, text) => {
      nativeCommands.push(command);
      assert.equal(command, "insertText");
      const range = page.window.getSelection().getRangeAt(0);
      range.insertNode(page.document.createTextNode(text));
      editor.dispatchEvent(new page.window.InputEvent("input", { bubbles: true, inputType: "insertText" }));
      return true;
    };
    page.run("content.js"); await page.settle();
    const text = `Segue o vídeo: Tipo de documento | Cadastro - ${initialCatalog.items[0].url}`;
    const expected = "Olá, cliente! " + text;
    assert.equal(page.send({ type: "SV_INSERT", text }).ok, true);
    assert.deepEqual(nativeCommands, ["insertText"]);
    assert.equal(readableText(editor), expected);
    assert.equal(inputText, expected);
    assert.equal(editor.textContent, expected);
    assert.equal(editor.querySelector("b").textContent, "cliente");
    assert.equal(count, 1);
    assert.equal(sentText, undefined, "inserting must not send automatically");
    page.document.getElementById("fixture-send").click();
    assert.equal(sentText, expected, "a later plain-text read for sending must keep every separator");
  } finally { page.close(); }
});
test("fallback after refused or throwing native edits removes line breaks and keeps HTML inert", async () => {
  for (const nativeEdit of [() => false, () => { throw new Error("Editing unavailable"); }]) {
    const page = pageHarness();
    try {
      const editor = page.document.getElementById("input_envio_msg");
      page.document.execCommand = nativeEdit;
      let inputText;
      editor.addEventListener("input", () => { inputText = editor.textContent; });
      page.run("content.js"); await page.settle();
      const text = `Veja <este> & "vídeo":\nAssunto | <img src=x onerror=alert(1)>\n${initialCatalog.items[0].url}`;
      const expected = `Veja <este> & "vídeo": Assunto | <img src=x onerror=alert(1)> ${initialCatalog.items[0].url}`;
      assert.equal(page.send({ type: "SV_INSERT", text }).ok, true);
      assert.equal(editor.textContent, expected);
      assert.equal(readableText(editor), expected);
      assert.equal(inputText, expected);
      assert.equal(editor.querySelector("img,script,este"), null);
      assert.equal(editor.childElementCount, 0, "fallback must insert only a text node");
    } finally { page.close(); }
  }
});
test("successive insertions add only a space with no introduction and with link only", async () => {
  const page = pageHarness();
  try {
    const editor = page.document.getElementById("input_envio_msg");
    page.run("content.js"); await page.settle();
    const first = `Tutorial sem assunto - ${initialCatalog.items[0].url}`;
    const second = initialCatalog.items[1].url;
    assert.equal(page.send({ type: "SV_INSERT", text: first }).ok, true);
    assert.equal(page.send({ type: "SV_INSERT", text: second }).ok, true);
    assert.equal(editor.textContent, first + " " + second);
    assert.equal(readableText(editor), first + " " + second);
  } finally { page.close(); }
});
test("repeated injection and replacing the chat keep exactly one trigger", async () => {
  const page = pageHarness();
  try {
    page.run("content.js"); await page.settle(); page.run("content.js");
    assert.equal(page.runtimeMessages.listeners.size, 1);
    const next = page.document.createElement("div"); next.innerHTML = fixture;
    page.document.getElementById("fixture-chat").replaceWith(next.querySelector("#fixture-chat"));
    await page.settle();
    assert.equal(page.document.querySelectorAll("#opa-speedvideos-trigger").length, 1);
    assert.equal(page.send({ type: "SV_INSERT", text: "Depois da troca" }).ok, true);
    assert.equal(readableText(page.document.getElementById("input_envio_msg")), "Depois da troca");
    page.send({ type: "SV_DISABLE" });
    assert.equal(page.document.querySelectorAll("#opa-speedvideos-trigger").length, 0);
    assert.equal(page.runtimeMessages.listeners.size, 0);
  } finally { page.close(); }
});
test("content adapter does not activate on another port or origin", async () => {
  for (const url of [`${origin}:8443/chat`, "https://other.example/chat"]) {
    const page = pageHarness(url);
    try {
      page.run("content.js"); await page.settle();
      assert.equal(page.document.getElementById("opa-speedvideos-trigger"), null);
      assert.equal(page.runtimeMessages.listeners.size, 0);
    } finally { page.close(); }
  }
});
test("chat button opens the catalog and inserting closes it with a draft ready for review", async () => {
  const page = pageHarness();
  try {
    page.run("content.js"); await page.settle();
    const trigger = page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button");
    trigger.click(); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel");
    assert.ok(panel);
    assert.equal(panel.shadowRoot.querySelectorAll(".sv-card").length, fiscalCount);
    assert.equal(trigger.getAttribute("aria-expanded"), "true");
    const url = panel.shadowRoot.querySelector(".sv-link").href;
    panel.shadowRoot.querySelector(".sv-primary").click(); await page.settle();
    assert.ok(readableText(page.document.getElementById("input_envio_msg")).endsWith(url));
    assert.equal(page.document.getElementById("opa-speedvideos-panel"), null);
    assert.equal(trigger.getAttribute("aria-expanded"), "false");
    assert.equal(page.document.activeElement.id, "input_envio_msg");
  } finally { page.close(); }
});
test("video search keeps keyboard events away from Opa shortcuts and preserves Escape", async () => {
  const page = pageHarness();
  try {
    page.run("content.js");
    const types = ["keydown", "keypress", "keyup"];
    const shortcuts = [];
    for (const type of types) {
      page.window.addEventListener(type, (event) => shortcuts.push(event.key), true);
    }
    function press(target, type, keys) {
      const event = new page.window.KeyboardEvent(type, { ...keys, bubbles: true, composed: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    }
    await page.settle();
    const trigger = page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button");
    trigger.click(); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel");
    const search = panel.shadowRoot.querySelector('input[type="search"]');
    assert.equal(panel.shadowRoot.activeElement, search);
    const keys = [{ key: "n" }, { key: "C", shiftKey: true }, { key: "c", ctrlKey: true },
      { key: "n", altKey: true }, { key: "n", metaKey: true }, { key: "F2" },
      { key: "ArrowLeft" }, { key: "Backspace" }, { key: "Tab" }];
    for (const type of types) {
      for (const key of keys) assert.equal(press(search, type, key).defaultPrevented, false);
    }
    assert.deepEqual(shortcuts, []);
    const initialCount = panel.shadowRoot.querySelectorAll(".sv-card").length;
    search.value = "nota fiscal";
    search.dispatchEvent(new page.window.InputEvent("input", { bubbles: true, composed: true }));
    assert.ok(panel.shadowRoot.querySelectorAll(".sv-card").length < initialCount);
    const sector = panel.shadowRoot.querySelector("select");
    sector.focus();
    press(sector, "keydown", { key: "c" });
    assert.deepEqual(shortcuts, ["c"]);
    search.focus();
    assert.equal(press(search, "keydown", { key: "Escape" }).defaultPrevented, true);
    assert.deepEqual(shortcuts, ["c"]);
    assert.equal(page.document.getElementById("opa-speedvideos-panel"), null);
    press(trigger, "keydown", { key: "n" });
    assert.deepEqual(shortcuts, ["c", "n"]);
  } finally { page.close(); }
});
test("catalog UI filters and inserts the selected link, and treats names as text", async () => {
  const page = pageHarness();
  try {
    let inserted;
    const container = page.document.createElement("div"); page.document.body.append(container);
    const state = (await page.window.SpeedVideosView.send({ type: "SV_STATE" })).state;
    const view = page.window.SpeedVideosView.mount(container, { state, onInsert: async (text) => { inserted = text; } });
    assert.equal(container.querySelectorAll(".sv-card").length, fiscalCount);
    const search = container.querySelector('input[type="search"]'); search.value = "certificado a1";
    search.dispatchEvent(new page.window.Event("input"));
    assert.ok(container.querySelectorAll(".sv-card").length > 0);
    container.querySelectorAll('input[type="checkbox"]')[1].checked = false;
    const link = container.querySelector(".sv-link").href;
    container.querySelector(".sv-primary").click(); await page.settle(); assert.equal(inserted, link);
    container.querySelector(".sv-star").click(); await page.settle();
    const favoriteOnly = container.querySelector('input[type="checkbox"]'); favoriteOnly.checked = true;
    favoriteOnly.dispatchEvent(new page.window.Event("change"));
    assert.equal(container.querySelectorAll(".sv-card").length, 1);
    assert.equal(container.querySelector(".sv-star").getAttribute("aria-pressed"), "true");
    view.destroy();
    const unsafeTitle = '<img src="x" onerror="alert(1)">';
    const item = { ...state.catalog.items[0], title: unsafeTitle, displayTitle: "Assunto | " + unsafeTitle };
    const next = page.window.SpeedVideosView.mount(container, { state: { ...state, catalog: { items: [item] } }, onInsert: async () => {} });
    assert.equal(container.querySelector("h3").textContent, "Assunto | " + unsafeTitle); assert.equal(container.querySelector("img"), null);
    next.destroy();
  } finally { page.close(); }
});
test("popup refuses to insert into an unrelated active tab", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.setActiveUrl("https://unrelated.example/"); page.run("popup.js"); await page.settle();
    page.document.querySelector(".sv-primary").click(); await page.settle();
    assert.match(page.document.querySelector(".sv-status").textContent, /suporte\.ixcsoft\.com\.br/);
    assert.equal(page.requests.filter((r) => r.type === "SV_INSERT").length, 0);
  } finally { page.close(); }
});
test("stock catalog includes both branches of the parent folder and preserves the existing videos", () => {
  const page = pageHarness();
  try {
    const core = page.window.SpeedVideosCore;
    const catalog = core.validateCatalog(stockCatalog, "estoque");
    assert.equal(catalog.source.folderId, stockFolderId);
    assert.equal(catalog.items.length, 250);
    const previousPath = catalog.folders.find((folder) => folder.folderId === oldStockFolderId).path;
    assert.equal(catalog.items.filter((item) => item.folderPath.startsWith(previousPath)).length, 184);
    assert.ok(core.search(catalog.items, "fator cabo drop").length > 0);
    assert.ok(core.search(catalog.items, "produtos no estoque quantidade").length > 0);
    assert.ok(core.search(catalog.items, "comodato").length > 0);
    assert.equal(core.itemFromFile("03-03-2026 -Manter conectado mobile.mp4", catalog.items[0].url, "Estoque").title, "Manter conectado mobile");
    assert.equal(core.itemFromFile("03-03-2026 -Manter conectado mobile.mp4", catalog.items[0].url, "Estoque").dateInFilename, "2026-03-03");
    if (process.env.SPEEDVIDEOS_STOCK_HTML) {
      const actual = core.parsePublicFolder(fs.readFileSync(process.env.SPEEDVIDEOS_STOCK_HTML, "utf8"), "estoque");
      assert.equal(actual.items.length, 171);
      const rootItems = stockCatalog.items.filter((item) => item.folderId === oldStockFolderId);
      assert.deepEqual([...actual.items.map((i) => i.id)].sort(), rootItems.map((i) => i.id).sort());
      assert.equal(actual.source.folderId, stockFolderId);
    }
  } finally { page.close(); }
});
test("worker remembers the selected area and rejects unknown areas", async () => {
  const worker = workerHarness();
  const selected = await worker.send({ type: "SV_SET_AREA", areaId: "estoque" });
  assert.equal(selected.ok, true); assert.equal(selected.state.activeArea, "estoque");
  assert.equal(selected.state.catalog.items.length, stockCount);
  assert.equal((await worker.send({ type: "SV_STATE" })).state.activeArea, "estoque");
  assert.equal((await worker.send({ type: "SV_SET_AREA", areaId: "comercial" })).ok, false);
  assert.equal(worker.stored.activeArea, "estoque");
  await worker.send({ type: "SV_SET_AREA", areaId: "fiscal" });
  assert.equal((await worker.send({ type: "SV_STATE" })).state.catalog.items.length, fiscalCount);
});
test("version 0.1 configuration, fiscal catalog, favorites and sync time survive the update", async () => {
  const worker = workerHarness();
  const previous = clone(initialCatalog); delete previous.areaId; previous.snapshotDate = "2026-10-06";
  worker.stored.catalog = previous; worker.stored.opaOrigin = origin;
  worker.stored.favorites = [previous.items[0].id]; worker.stored.lastSync = "2026-10-06T15:00:00Z";
  const { state } = await worker.send({ type: "SV_STATE" });
  assert.equal(state.catalogs.fiscal.snapshotDate, "2026-10-06");
  assert.equal(state.catalogs.estoque.items.length, stockCount);
  assert.equal(state.opaOrigin, origin); assert.equal(state.favorites[0], previous.items[0].id);
  assert.equal(state.lastSyncByArea.fiscal, worker.stored.lastSync);
  await worker.send({ type: "SV_SAVE_CATALOG", areaId: "estoque", catalog: stockCatalog });
  assert.equal((await worker.send({ type: "SV_STATE" })).state.catalogs.fiscal.snapshotDate, "2026-10-06");
});
test("stock catalog changes source for existing users and retains saved videos, favorites and titles", async () => {
  const core = coreContext();
  const previous = clone(stockCatalog);
  const oldFolder = previous.folders.find((folder) => folder.folderId === oldStockFolderId);
  previous.source.folderId = oldStockFolderId;
  previous.items = previous.items.filter((item) => item.folderPath.startsWith(oldFolder.path));
  const savedOnly = core.itemFromFile("Relatório | Vídeo salvo do Drive.mp4",
    "https://drive.google.com/file/d/saved-stock-video/view", "Estoque");
  previous.items.push({ ...savedOnly, folderId: oldFolder.folderId, folderPath: "Estoque" });
  const favorite = previous.items[0].id;
  const worker = workerHarness({
    catalogs: { estoque: previous }, activeArea: "estoque", favorites: [favorite, savedOnly.id],
    videoTitles: { [favorite]: "Meu título de Estoque" }, lastSyncByArea: { estoque: "2026-12-04T10:00:00Z" },
  });
  const { ok, state } = await worker.send({ type: "SV_STATE" });
  assert.equal(ok, true);
  assert.equal(state.activeArea, "estoque");
  assert.equal(state.catalog.source.folderId, stockFolderId);
  assert.equal(state.catalog.items.length, stockCount + 1);
  assert.equal(state.catalog.items.find((item) => item.id === savedOnly.id).folderPath, oldFolder.path);
  assert.equal(state.catalog.items.find((item) => item.id === favorite).displayTitle, "Meu título de Estoque");
  assert.deepEqual(state.favorites, [favorite, savedOnly.id]);
  assert.equal(state.lastSync, null);
});
test("new bundled videos appear in older saved catalogs while keeping settings and newer Drive snapshots", async () => {
  const previous = clone(initialCatalog);
  const released = previous.items.pop();
  previous.itemCount = previous.items.length;
  previous.snapshotDate = "2026-10-01";
  const favorite = previous.items[0].id;
  const storedOnly = clone(previous.items[0]);
  storedOnly.id = "saved-only-video";
  storedOnly.url = "https://drive.google.com/file/d/saved-only-video/view?usp=drive_web";
  previous.items.push(storedOnly); previous.itemCount++;
  const worker = workerHarness({ catalogs: { fiscal: previous }, favorites: [favorite], activeArea: "fiscal",
    introduction: "Meu texto:", includeTitle: false, videoTitles: { [released.id]: "Título personalizado" },
    lastSyncByArea: { fiscal: "2026-10-01T12:00:00Z" } });
  const { state } = await worker.send({ type: "SV_STATE" });
  assert.equal(state.catalog.items.filter((item) => item.id === released.id).length, 1);
  assert.ok(state.catalog.items.some((item) => item.id === storedOnly.id));
  assert.equal(state.catalog.items.find((item) => item.id === released.id).displayTitle, "Título personalizado");
  assert.deepEqual(state.favorites, [favorite]);
  assert.equal(state.includeTitle, false); assert.equal(state.introduction, "Meu texto:");
  assert.equal(state.lastSync, "2026-10-01T12:00:00Z");
  assert.equal(worker.stored.catalogs.fiscal.items.some((item) => item.id === released.id), false);
  const restarted = workerHarness(worker.stored);
  assert.equal((await restarted.send({ type: "SV_STATE" })).state.catalog.items.filter((item) => item.id === released.id).length, 1);

  for (const snapshotDate of [initialCatalog.snapshotDate, "2099-01-01"]) {
    const current = clone(previous); current.snapshotDate = snapshotDate;
    const newer = workerHarness({ catalogs: { fiscal: current } });
    assert.equal((await newer.send({ type: "SV_STATE" })).state.catalog.items.some((item) => item.id === released.id), false);
  }
});
test("stock fetch uses the stock folder and its update cannot overwrite the fiscal catalog", async () => {
  const worker = workerHarness(); worker.allowed.add("https://drive.google.com/*");
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview", text: async () => "<p>fixture</p>" });
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "estoque" })).ok, true);
  assert.ok(worker.network[0].url.includes(stockFolderId));
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: "estoque", catalog: initialCatalog })).ok, false);
  await worker.send({ type: "SV_SAVE_CATALOG", areaId: "estoque", catalog: stockCatalog });
  assert.equal(worker.stored.catalogs.estoque.itemCount, stockCount);
  assert.equal(worker.stored.catalogs.fiscal, undefined);
  const { state } = await worker.send({ type: "SV_STATE" });
  assert.equal(state.catalogs.fiscal.items.length, fiscalCount);
  assert.equal(state.catalogs.estoque.items.length, stockCount);
});
test("simultaneous area updates and favorites preserve both catalogs", async () => {
  const worker = workerHarness();
  await Promise.all([
    worker.send({ type: "SV_SAVE_CATALOG", areaId: "fiscal", catalog: initialCatalog }),
    worker.send({ type: "SV_SAVE_CATALOG", areaId: "estoque", catalog: stockCatalog }),
    worker.send({ type: "SV_FAVORITE", id: initialCatalog.items[0].id }),
    worker.send({ type: "SV_FAVORITE", id: stockCatalog.items[0].id })
  ]);
  assert.equal(worker.stored.catalogs.fiscal.itemCount, fiscalCount);
  assert.equal(worker.stored.catalogs.estoque.itemCount, stockCount);
  assert.ok(worker.stored.favorites.includes(initialCatalog.items[0].id));
  assert.ok(worker.stored.favorites.includes(stockCatalog.items[0].id));
});
test("chat area switch clears fiscal filters and inserts a stock link", async () => {
  const page = pageHarness();
  try {
    page.run("content.js"); await page.settle();
    page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button").click(); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel").shadowRoot;
    const input = panel.querySelector('input[type="search"]'); input.value = "nfcom"; input.dispatchEvent(new page.window.Event("input"));
    assert.ok(panel.querySelectorAll(".sv-card").length < fiscalCount);
    const favorites = panel.querySelector('input[type="checkbox"]'); favorites.checked = true;
    favorites.dispatchEvent(new page.window.Event("change"));
    const sector = panel.querySelector(".sv-sector-select"); sector.value = "estoque";
    sector.dispatchEvent(new page.window.Event("change")); await page.settle();
    assert.equal(input.value, ""); assert.equal(favorites.checked, false);
    assert.equal(panel.querySelectorAll(".sv-card").length, stockCount);
    assert.equal(sector.value, "estoque");
    const url = panel.querySelector(".sv-link").href;
    assert.ok(stockCatalog.items.some((item) => item.url === url));
    panel.querySelector(".sv-primary").click(); await page.settle();
    assert.ok(readableText(page.document.getElementById("input_envio_msg")).endsWith(url));
  } finally { page.close(); }
});
test("popup has a sector dropdown and retains favorites when switching back", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.run("popup.js"); await page.settle();
    const firstId = page.document.querySelector(".sv-link").href;
    page.document.querySelector(".sv-star").click(); await page.settle();
    const sector = page.document.querySelector(".sv-sector-select");
    assert.ok(sector.closest(".sv-header-actions"));
    assert.ok(sector.closest(".sv-header-actions").querySelector(".sv-refresh"));
    assert.equal(page.document.querySelector(".sv-controls .sv-sector-select"), null);
    assert.equal(sector.options.length, coreContext().areas.length); assert.equal(page.document.querySelector(".sv-area-btn"), null);
    sector.value = "estoque"; sector.dispatchEvent(new page.window.Event("change")); await page.settle();
    assert.equal(page.document.querySelectorAll(".sv-card").length, stockCount);
    sector.value = "fiscal"; sector.dispatchEvent(new page.window.Event("change")); await page.settle();
    const favorites = page.document.querySelector('input[type="checkbox"]'); favorites.checked = true;
    favorites.dispatchEvent(new page.window.Event("change"));
    assert.equal(page.document.querySelectorAll(".sv-card").length, 1);
    assert.equal(page.document.querySelector(".sv-link").href, firstId);
  } finally { page.close(); }
});
const usefulFiscalLinks = [
  ["Link PowerBI NFS-e", "https://app.powerbi.com/view?r=eyJrIjoiNGQ4YTcxNmMtMzdhNC00Mzc5LTllM2EtMjY1MTM3NWQyZDgyIiwidCI6IjZmNDlhYTQzLTgyMmEtNGMyMC05NjcwLWRiNzcwMGJmMWViMCJ9&pageName=608609c2e0a53d7a3c6e"],
  ["Link Portal NFCom", "https://dfe-portal.svrs.rs.gov.br/Nfcom"],
  ["Link Consulta NF-e", "https://www.nfe.fazenda.gov.br/portal/consultaRecaptcha.aspx?tipoConsulta=resumo&tipoConteudo=7PhJ+gAVw2g="],
  ["Link Cadastro Centralizado de Contribuintes — CCC", "https://dfe-portal.svrs.rs.gov.br/NFE/CCC"]
];
test("useful links copy only the exact URL in the popup and chat without inserting or sending", async () => {
  for (const inChat of [false, true]) {
    const page = inChat ? pageHarness() : pageHarness(`${origin}/chat`, '<main id="app"></main>');
    try {
      const copied = [];
      Object.defineProperty(page.window.navigator, "clipboard", { value: { writeText: async (text) => copied.push(text) } });
      let sent = 0;
      if (inChat) {
        page.document.getElementById("input_envio_msg").textContent = "Rascunho preservado";
        page.document.getElementById("fixture-send").addEventListener("click", () => sent++);
      }
      page.run(inChat ? "content.js" : "popup.js"); await page.settle();
      if (inChat) {
        page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button").click(); await page.settle();
      }
      const root = inChat ? page.document.getElementById("opa-speedvideos-panel").shadowRoot : page.document;
      const menu = root.querySelector(".sv-useful-links");
      const toggle = menu.querySelector("summary");
      assert.equal(menu.hidden, false);
      const buttons = [...menu.querySelectorAll("button")];
      assert.deepEqual(buttons.map((button) => button.textContent), usefulFiscalLinks.map(([label]) => label));
      assert.equal(menu.textContent.includes("https://"), false);
      assert.equal(menu.querySelector("a"), null);
      for (const [index, [, url]] of usefulFiscalLinks.entries()) {
        toggle.click(); assert.equal(menu.open, true);
        buttons[index].click(); await page.settle();
        assert.equal(copied.at(-1), url);
        assert.equal(menu.open, false);
        assert.equal(root.activeElement, toggle);
        assert.equal(root.querySelector(".sv-status").textContent, "Link copiado.");
      }
      assert.equal(copied.length, 4); assert.equal(sent, 0);
      assert.equal(page.requests.some((request) => request.type === "SV_INSERT" || request.type === "SV_FETCH_FOLDER"), false);
      if (inChat) assert.equal(page.document.getElementById("input_envio_msg").textContent, "Rascunho preservado");
    } finally { page.close(); }
  }
});
test("useful links are exclusive to Fiscal and close when switching sectors or to a personal folder", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    const state = (await page.window.SpeedVideosView.send({ type: "SV_STATE" })).state;
    const folder = page.window.SpeedVideosCore.personalFolderFromUrl("https://drive.google.com/drive/folders/my-fiscal", "Fiscal");
    state.personalFolders = [folder]; state.catalogs[folder.id] = clone(initialCatalog); page.setState(state);
    page.run("popup.js"); await page.settle();
    const menu = page.document.querySelector(".sv-useful-links");
    const select = page.document.querySelector(".sv-sector-select");
    for (const areaId of ["estoque", "financeiro", "integracoes", folder.id]) {
      menu.querySelector("summary").click(); assert.equal(menu.open, true);
      select.value = areaId; select.dispatchEvent(new page.window.Event("change")); await page.settle();
      assert.equal(menu.hidden, true); assert.equal(menu.open, false);
      select.value = "fiscal"; select.dispatchEvent(new page.window.Event("change")); await page.settle();
      assert.equal(menu.hidden, false); assert.equal(menu.open, false);
    }
  } finally { page.close(); }
});
test("useful links close on outside clicks and Escape closes the menu before the chat panel", async () => {
  const page = pageHarness();
  try {
    page.run("content.js"); await page.settle();
    page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button").click(); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel");
    const root = panel.shadowRoot;
    const menu = root.querySelector(".sv-useful-links");
    const toggle = menu.querySelector("summary");
    toggle.click();
    toggle.dispatchEvent(new page.window.Event("pointerdown", { bubbles: true, composed: true }));
    assert.equal(menu.open, true);
    root.querySelector('input[type="search"]').dispatchEvent(new page.window.Event("pointerdown", { bubbles: true, composed: true }));
    assert.equal(menu.open, false); assert.equal(panel.isConnected, true);
    toggle.click();
    toggle.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    assert.equal(menu.open, false); assert.equal(panel.isConnected, true); assert.equal(root.activeElement, toggle);
    toggle.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    assert.equal(panel.isConnected, false);
  } finally { page.close(); }
});
test("useful link copy reports clipboard failures and preserves exact URLs with the copy fallback", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    Object.defineProperty(page.window.navigator, "clipboard", { configurable: true,
      value: { writeText: async () => { throw new Error("Cópia bloqueada pelo navegador."); } } });
    page.run("popup.js"); await page.settle();
    const menu = page.document.querySelector(".sv-useful-links");
    menu.querySelector("summary").click(); menu.querySelector("button").click(); await page.settle();
    const feedback = page.document.querySelector(".sv-status");
    assert.equal(feedback.dataset.error, "true"); assert.equal(feedback.textContent, "Cópia bloqueada pelo navegador.");
    delete page.window.navigator.clipboard;
    let copied;
    page.document.execCommand = (command) => {
      assert.equal(command, "copy");
      const input = page.document.querySelector("textarea");
      copied = input.value.slice(input.selectionStart, input.selectionEnd); return true;
    };
    menu.querySelector("summary").click(); menu.querySelectorAll("button")[2].click(); await page.settle();
    assert.equal(copied, usefulFiscalLinks[2][1]);
    assert.equal(feedback.dataset.error, "false"); assert.equal(feedback.textContent, "Link copiado.");
    assert.equal(page.document.querySelector("textarea"), null);
    assert.equal(page.document.activeElement, menu.querySelector("summary"));
    menu.querySelector("summary").click();
    menu.querySelector("summary").dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(menu.open, false);
  } finally { page.close(); }
});
test("options refreshes only the chosen area and displays its own count and source", async () => {
  const page = pageHarness(`${origin}/chat`, source("options.html"));
  try {
    page.window.chrome.permissions = { request: async () => true };
    page.run("options.js"); await page.settle();
    const select = page.document.getElementById("catalog-area"); select.value = "estoque";
    select.dispatchEvent(new page.window.Event("change"));
    assert.match(page.document.getElementById("catalog-info").textContent, new RegExp(`Estoque: ${stockCount}`));
    assert.ok(page.document.getElementById("folder-link").href.includes(stockFolderId));
    page.document.getElementById("update").click(); await page.settle();
    assert.equal(page.requests.find((r) => r.type === "SV_FETCH_FOLDER").areaId, "estoque");
    assert.equal(page.requests.find((r) => r.type === "SV_SAVE_CATALOG").areaId, "estoque");
    assert.match(page.document.getElementById("update-status").textContent, new RegExp(`Estoque atualizado: ${stockCount}`));
  } finally { page.close(); }
});
function withNewVideo(catalog, areaId) {
  const copy = clone(catalog);
  const topic = areaId === "fiscal" ? "NFCom" : "Colaborador";
  const filename = `07/10/2026 - ${topic} | Novo tutorial de teste.mp4`;
  const item = coreContext().itemFromFile(filename, `https://drive.google.com/file/d/mock-new-${areaId}/view?usp=drive_web`, areaId === "fiscal" ? "Fiscal" : "Estoque");
  copy.items.push(clone(item)); copy.itemCount = copy.items.length; return copy;
}
test("refresh button discovers new videos in both folders while preserving area, filters and favorites", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.setRemoteCatalog("fiscal", withNewVideo(initialCatalog, "fiscal"));
    page.setRemoteCatalog("estoque", withNewVideo(stockCatalog, "estoque"));
    page.run("popup.js"); await page.settle();
    const favoriteUrl = page.document.querySelector(".sv-link").href;
    page.document.querySelector(".sv-star").click(); await page.settle();
    const input = page.document.querySelector('input[type="search"]'); input.value = "nfcom";
    input.dispatchEvent(new page.window.Event("input"));
    const button = page.document.querySelector(".sv-refresh");
    button.click(); button.click();
    assert.equal(button.disabled, true); await page.settle();
    const state = (await page.window.SpeedVideosView.send({ type: "SV_STATE" })).state;
    assert.equal(state.catalogs.fiscal.items.length, fiscalCount + 1); assert.equal(state.catalogs.estoque.items.length, stockCount + 1);
    assert.equal(state.activeArea, "fiscal"); assert.equal(input.value, "nfcom");
    assert.ok(state.catalogs.fiscal.items.some((item) => item.id === "mock-new-fiscal"));
    assert.ok(state.catalogs.estoque.items.some((item) => item.id === "mock-new-estoque"));
    assert.ok(state.favorites.some((id) => state.catalogs.fiscal.items.find((item) => item.id === id)?.url === favoriteUrl));
    assert.match(page.document.querySelector(".sv-status").textContent, /Fiscal: 1 novo vídeo/);
    assert.match(page.document.querySelector(".sv-status").textContent, /Estoque: 1 novo vídeo/);
    assert.equal(page.requests.filter((r) => r.type === "SV_REQUEST_DRIVE").length, 1);
    assert.equal(button.disabled, false); assert.equal(button.textContent, "Atualizar");
  } finally { page.close(); }
});
test("refresh in the chat works without exposing the permissions API to the content script", async () => {
  const page = pageHarness();
  try {
    assert.equal(page.window.chrome.permissions, undefined);
    page.setRemoteCatalog("estoque", withNewVideo(stockCatalog, "estoque"));
    page.run("content.js"); await page.settle();
    page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button").click(); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel").shadowRoot;
    panel.querySelector(".sv-refresh").click(); await page.settle();
    const sector = panel.querySelector(".sv-sector-select"); sector.value = "estoque";
    sector.dispatchEvent(new page.window.Event("change")); await page.settle();
    assert.equal(panel.querySelectorAll(".sv-card").length, stockCount + 1);
    assert.ok([...panel.querySelectorAll(".sv-link")].some((link) => link.href.includes("mock-new-estoque")));
    assert.equal(readableText(page.document.getElementById("input_envio_msg")), "");
  } finally { page.close(); }
});
test("refresh with no additions reports that the catalogs are current", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.run("popup.js"); await page.settle(); page.document.querySelector(".sv-refresh").click(); await page.settle();
    assert.match(page.document.querySelector(".sv-status").textContent, /Fiscal: sem novos vídeos/);
    assert.match(page.document.querySelector(".sv-status").textContent, /Estoque: sem novos vídeos/);
  } finally { page.close(); }
});
test("a failed folder preserves its catalog while the other folder receives new videos", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.setFetchFailure("fiscal", "Sem resposta do Drive.");
    page.setRemoteCatalog("estoque", withNewVideo(stockCatalog, "estoque"));
    page.run("popup.js"); await page.settle(); page.document.querySelector(".sv-refresh").click(); await page.settle();
    const { state } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    assert.equal(state.catalogs.fiscal.items.length, fiscalCount); assert.equal(state.catalogs.estoque.items.length, stockCount + 1);
    assert.equal(page.requests.filter((r) => r.type === "SV_SAVE_CATALOG").length, coreContext().areas.length - 1);
    const status = page.document.querySelector(".sv-status");
    assert.equal(status.dataset.error, "true"); assert.match(status.textContent, /Fiscal: atualização falhou/);
    assert.match(status.textContent, /Estoque: 1 novo vídeo/);
  } finally { page.close(); }
});
test("empty or login responses never erase a saved catalog", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.setRemoteHtml("fiscal", '<html><body><p>Faça login</p></body></html>');
    page.setRemoteHtml("estoque", "");
    page.setRemoteHtml("financeiro", "");
    page.setRemoteHtml("integracoes", "");
    page.run("popup.js"); await page.settle(); page.document.querySelector(".sv-refresh").click(); await page.settle();
    const { state } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    assert.equal(state.catalogs.fiscal.items.length, fiscalCount); assert.equal(state.catalogs.estoque.items.length, stockCount);
    assert.equal(page.requests.filter((r) => r.type === "SV_SAVE_CATALOG").length, 0);
    assert.equal(page.document.querySelector(".sv-status").dataset.error, "true");
  } finally { page.close(); }
});
test("denied Drive permission makes no folder requests or catalog writes", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    page.setPermissionGranted(false); page.run("popup.js"); await page.settle();
    page.document.querySelector(".sv-refresh").click(); await page.settle();
    assert.equal(page.requests.filter((r) => r.type === "SV_FETCH_FOLDER" || r.type === "SV_SAVE_CATALOG").length, 0);
    assert.match(page.document.querySelector(".sv-status").textContent, /não foi permitida/);
    assert.equal(page.document.querySelector(".sv-refresh").disabled, false);
  } finally { page.close(); }
});
test("worker only requests the fixed Drive permission and honors permission refusal", async () => {
  const worker = workerHarness();
  const granted = await worker.send({ type: "SV_REQUEST_DRIVE", origins: ["https://unrelated.example/*"] });
  assert.equal(granted.granted, true);
  assert.deepEqual(worker.permissionRequests, [{ origins: ["https://drive.google.com/*"] }]);
  worker.setPermissionGranted(false);
  assert.equal((await worker.send({ type: "SV_REQUEST_DRIVE" })).granted, false);
});
test("worker permits refresh only from its pages or the fixed top-level Opa tab", async () => {
  const worker = workerHarness(); worker.stored.opaOrigin = origin;
  const sender = { tab: { id: 1 }, frameId: 0 };
  const granted = await worker.send({ type: "SV_REQUEST_DRIVE" }, `${origin}/chat`, sender);
  assert.equal(granted.granted, true);
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview", text: async () => "<p>fixture</p>" });
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "fiscal" }, `${origin}/chat`, sender)).ok, true);
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: "fiscal", catalog: initialCatalog }, `${origin}/chat`, sender)).ok, true);
  for (const url of ["https://other.example/chat", `${origin}:8443/chat`]) {
    assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "fiscal" }, url, sender)).ok, false);
  }
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "fiscal" }, `${origin}/chat`, { tab: { id: 1 }, frameId: 2 })).ok, false);
  assert.equal((await worker.send({ type: "SV_SET_ORIGIN", origin: "https://other.example" }, `${origin}/chat`, sender)).ok, false);
});

test("a new install automatically activates the fixed Opa without requesting permissions or using the network", async () => {
  const worker = workerHarness();
  assert.equal((await worker.send({ type: "SV_STATE" })).state.opaOrigin, origin);
  await worker.lifecycle("onInstalled");
  assert.equal(worker.stored.opaOrigin, origin);
  assert.equal(worker.registered.size, 1);
  assert.equal([...worker.registered.values()][0].matches.join(","), opaPattern);
  assert.equal([...worker.registered.values()][0].runAt, "document_start");
  assert.deepEqual(worker.injections.map((entry) => entry.target.tabId), [1]);
  assert.equal(worker.permissionRequests.length, 0);
  assert.equal(worker.network.length, 0);
});

test("update migrates a former Opa URL while preserving both catalogs, favorites and the selected area", async () => {
  const previous = { opaOrigin: "https://old.example", catalogs: { fiscal: clone(initialCatalog), estoque: clone(stockCatalog) },
    favorites: [initialCatalog.items[0].id, stockCatalog.items[0].id], activeArea: "estoque",
    lastSyncByArea: { fiscal: "2026-10-07T15:00:00Z", estoque: "2026-10-07T16:00:00Z" } };
  const worker = workerHarness(previous);
  worker.registered.set("speedvideos-opa-chat", { id: "speedvideos-opa-chat", matches: ["https://old.example/*"] });
  await worker.lifecycle("onInstalled");
  assert.deepEqual(worker.stored, { ...previous, opaOrigin: origin });
  assert.equal([...worker.registered.values()][0].matches.join(","), opaPattern);
  const { state } = await worker.send({ type: "SV_STATE" });
  assert.equal(state.activeArea, "estoque"); assert.equal(state.catalog.items.length, stockCount);
  assert.equal(worker.network.length, 0);
});

test("startup restores the registration and a prior manual disable remains disabled through update", async () => {
  const worker = workerHarness();
  await worker.lifecycle("onStartup");
  assert.equal(worker.registered.size, 1); assert.equal(worker.injections.length, 0);
  const disabled = workerHarness({ opaOrigin: "", favorites: [initialCatalog.items[0].id] });
  await disabled.lifecycle("onInstalled"); await disabled.lifecycle("onStartup");
  assert.equal((await disabled.send({ type: "SV_STATE" })).state.opaOrigin, "");
  assert.equal(disabled.registered.size, 0); assert.equal(disabled.injections.length, 0);
  assert.equal(disabled.stored.favorites[0], initialCatalog.items[0].id);
});

test("withheld Opa access prevents installation injection and granting it restores the integration", async () => {
  const worker = workerHarness(); worker.allowed.delete(opaPattern);
  await worker.lifecycle("onInstalled");
  assert.equal(worker.registered.size, 0); assert.equal(worker.injections.length, 0);
  worker.allowed.add(opaPattern);
  await worker.permissionEvent("onAdded", [opaPattern]);
  assert.equal(worker.registered.size, 1); assert.equal(worker.injections.length, 1);
});

test("even extension pages cannot configure HTTP, other hosts, alternate ports or embedded credentials", async () => {
  const worker = workerHarness();
  for (const bad of ["https://other.example", "http://suporte.ixcsoft.com.br", `${origin}:8443`,
    "https://suporte.ixcsoft.com.br.evil.test", "https://user:secret@suporte.ixcsoft.com.br"]) {
    assert.equal((await worker.send({ type: "SV_SET_ORIGIN", origin: bad })).ok, false, bad);
  }
  assert.deepEqual(worker.stored, {}); assert.equal(worker.injections.length, 0);
  assert.equal(worker.permissionRequests.length, 0);
});

test("all worker actions reject unrelated hosts and subframes before requesting access or changing data", async () => {
  const worker = workerHarness();
  for (const type of ["SV_STATE", "SV_SET_AREA", "SV_FAVORITE", "SV_SET_INCLUDE_TITLE", "SV_REQUEST_DRIVE", "SV_FETCH_FOLDER", "SV_SAVE_CATALOG", "SV_SET_VIDEO_TITLE", "SV_RESET_VIDEO_TITLE", "SV_OPTIONS"]) {
    const message = { type, areaId: "estoque", id: initialCatalog.items[0].id, catalog: stockCatalog, includeTitle: false };
    for (const url of ["https://other.example/chat", `${origin}:8443/chat`, "http://suporte.ixcsoft.com.br/chat"]) {
      assert.equal((await worker.send(message, url, { tab: { id: 1 }, frameId: 0 })).ok, false);
    }
    assert.equal((await worker.send(message, `${origin}/chat`, { tab: { id: 1 }, frameId: 2 })).ok, false);
  }
  assert.deepEqual(worker.stored, {}); assert.equal(worker.network.length, 0); assert.equal(worker.permissionRequests.length, 0);
});

test("options displays the fixed address without a URL field and toggles integration using only that address", async () => {
  const page = pageHarness(`${origin}/chat`, source("options.html"));
  try {
    const requested = [];
    page.window.chrome.permissions = { request: async (request) => { requested.push(clone(request)); return true; } };
    page.run("options.js"); await page.settle();
    assert.equal(page.document.querySelector('input[type="url"]'), null);
    assert.equal(page.document.getElementById("opa-address").href, `${origin}/`);
    assert.match(page.document.getElementById("opa-status").textContent, /Ativo em https:\/\/suporte\.ixcsoft\.com\.br/);
    assert.equal(requested.length, 0);
    page.document.getElementById("disable").click(); await page.settle();
    assert.equal((await page.window.SpeedVideosView.send({ type: "SV_STATE" })).state.opaOrigin, "");
    page.document.getElementById("opa-form").dispatchEvent(new page.window.Event("submit", { cancelable: true })); await page.settle();
    assert.deepEqual(requested, [{ origins: [opaPattern] }]);
    assert.equal((await page.window.SpeedVideosView.send({ type: "SV_STATE" })).state.opaOrigin, origin);
    assert.equal(page.document.getElementById("save").disabled, false);
  } finally { page.close(); }
});

test("content adapter rejects an unrelated page even if legacy state contains that page's origin", async () => {
  const page = pageHarness("https://old.example/chat");
  try {
    const { state } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    page.setState({ ...state, opaOrigin: "https://old.example" });
    page.run("content.js"); await page.settle();
    assert.equal(page.document.getElementById("opa-speedvideos-trigger"), null);
    assert.equal(page.runtimeMessages.listeners.size, 0);
  } finally { page.close(); }
});

function folderPage(items = [], folders = []) {
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  return `<div class="flip-contents">${items.map((item) => `<a href="${escape(item.url)}">${escape(item.originalFilename)}</a>`).join("")}${folders.map((folder) => `<a href="https://drive.google.com/drive/folders/${escape(folder.id)}"><span>${escape(folder.name)}</span></a>`).join("")}</div>`;
}

test("recursive refresh deduplicates videos and cycles and skips excluded folders at every depth", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    const rootId = page.window.SpeedVideosCore.areaConfig("estoque").folderId;
    const extra = withNewVideo(stockCatalog, "estoque").items.at(-1);
    page.setFolderHtml(rootId, folderPage(stockCatalog.items, [
      { id: "allowed-child", name: "Relatórios Query" }, { id: "skip-root", name: "FORA DE CONTEXTO" }
    ]));
    page.setFolderHtml("allowed-child", folderPage([extra, stockCatalog.items[0]], [
      { id: "allowed-grandchild", name: "Detalhes" }, { id: "skip-deep", name: "Vídeos para REGRÁVAR" },
      { id: rootId, name: "Atalho para a raiz" }
    ]));
    page.setFolderHtml("allowed-grandchild", folderPage([extra], [{ id: "allowed-child", name: "Voltar" }]));
    page.run("popup.js"); await page.settle(); page.document.querySelector(".sv-refresh").click(); await page.settle();
    const { state } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    assert.equal(state.catalogs.estoque.items.length, stockCount + 1);
    assert.equal(state.catalogs.estoque.folders.length, 3); assert.equal(state.catalogs.estoque.ignoredFolders.length, 2);
    const queries = page.requests.filter((request) => request.type === "SV_FETCH_FOLDER" && request.areaId === "estoque");
    assert.deepEqual(queries.map((request) => request.folderId), [rootId, "allowed-child", "allowed-grandchild"]);
    const found = state.catalogs.estoque.items.find((item) => item.id === extra.id);
    assert.equal(found.folderPath, "Estoque / Relatórios Query");
    assert.ok(page.window.SpeedVideosCore.search(state.catalogs.estoque.items, "query").some((item) => item.id === extra.id));
  } finally { page.close(); }
});

test("an empty accessible child and PDF files do not create video entries or stop a scan", async () => {
  const page = pageHarness();
  try {
    const rootId = page.window.SpeedVideosCore.areaConfig("estoque").folderId;
    const pdf = { originalFilename: "Modelo de O.S.pdf", url: "https://drive.google.com/file/d/example-pdf/view" };
    page.setFolderHtml(rootId, folderPage([stockCatalog.items[0], pdf], [{ id: "empty", name: "Pasta vazia" }]));
    page.setFolderHtml("empty", folderPage());
    const result = await page.window.SpeedVideosView.readCatalogTree("estoque");
    assert.equal(result.items.length, 1); assert.equal(result.folders.length, 2);
    assert.equal(result.items[0].id, stockCatalog.items[0].id);
  } finally { page.close(); }
});

test("a failed required subfolder retains the entire saved sector while the other sector can update", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    const rootId = page.window.SpeedVideosCore.areaConfig("estoque").folderId;
    page.setFolderHtml(rootId, folderPage([stockCatalog.items[0]], [{ id: "unreadable", name: "Subpasta restrita" }]));
    page.setFolderHtml("unreadable", new Error("A pasta não está pública."));
    page.setRemoteCatalog("fiscal", withNewVideo(initialCatalog, "fiscal"));
    page.run("popup.js"); await page.settle(); page.document.querySelector(".sv-refresh").click(); await page.settle();
    const { state } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    assert.equal(state.catalogs.fiscal.items.length, fiscalCount + 1); assert.equal(state.catalogs.estoque.items.length, stockCount);
    assert.equal(page.requests.filter((request) => request.type === "SV_SAVE_CATALOG" && request.areaId === "estoque").length, 0);
    assert.match(page.document.querySelector(".sv-status").textContent, /Subpasta restrita/);
  } finally { page.close(); }
});

test("worker accepts only subfolders discovered in the same sector scan and never permits excluded branches", async () => {
  const worker = workerHarness(); worker.allowed.add("https://drive.google.com/*");
  const rootId = coreContext().areaConfig("estoque").folderId;
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview", text: async () => folderPage([], [
    { id: "allowed-child", name: "Relatórios" }, { id: "skip-regravar", name: "REGRÁVAR" },
    { id: "skip-context", name: "Fora de contexto" }
  ]) }, rootId);
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview", text: async () => folderPage() }, "allowed-child");
  const scan = await worker.send({ type: "SV_FETCH_FOLDER", areaId: "estoque" }); assert.equal(scan.ok, true);
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "estoque", folderId: "allowed-child", scanId: scan.scanId })).ok, true);
  for (const folderId of ["skip-regravar", "skip-context", "not-in-this-folder"]) {
    assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "estoque", folderId, scanId: scan.scanId })).ok, false);
  }
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "fiscal", folderId: "allowed-child", scanId: scan.scanId })).ok, false);
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "estoque", folderId: "allowed-child" })).ok, false);
  assert.equal(worker.network.length, 2);
  assert.ok(worker.network.every((request) => request.options.credentials === "omit"));
});

test("excluded-folder matching ignores accents and case and worker extraction handles encoded names", () => {
  const core = coreContext();
  for (const name of ["Fora de contexto 2026", "FORA DO CONTEXTO - Fiscal", "Vídeos para REGRÁVAR", "regravar_old"]) assert.equal(core.isIgnoredFolder(name), true);
  for (const name of ["Relatórios Query", "Modelos de O.S Padrão", "Revisão geral"]) assert.equal(core.isIgnoredFolder(name), false);
  const html = '<a href="https://drive.google.com/drive/folders/skip"><b>Fora&#32;de&#32;contexto</b></a><a href="https://evil.test/drive/folders/nope">Vídeos</a>';
  const folders = core.foldersInHtml(html); assert.equal(folders.length, 1); assert.equal(core.isIgnoredFolder(folders[0].name), true);
});

test("custom introduction keeps the original fiscal subject and title with a pipe, omitting date and extension", () => {
  const core = coreContext();
  const item = core.itemFromFile("✔ 07_10_2026-NFCom (62) | Como alterar o CFOP.webm", "https://drive.google.com/file/d/sample-video/view");
  assert.equal(core.messageFor(item, true, "Olá! Segue a orientação:"), "Olá! Segue a orientação: NFCom (62) | Como alterar o CFOP - https://drive.google.com/file/d/sample-video/view");
  assert.equal(core.messageFor(item, true, ""), "NFCom (62) | Como alterar o CFOP - https://drive.google.com/file/d/sample-video/view");
  assert.equal(core.messageFor(item, false, "Qualquer mensagem"), item.url);
  assert.throws(() => core.validateIntroduction("a".repeat(2001)), /2.000/);
  assert.equal(core.itemFromFile("Modelo.pdf", item.url), null);
  const query = core.itemFromFile("Clientes sem OSs (Campos: ID Cliente | Nome cliente).webm", item.url, "Estoque");
  assert.equal(query.title, "Clientes sem OSs (Campos: ID Cliente | Nome cliente)");
});

test("single-line message format handles saved line breaks, an absent subject and a missing colon", () => {
  const core = coreContext();
  const url = "https://drive.google.com/file/d/single-line-video/view";
  const item = core.itemFromFile("Tutorial sem assunto.webm", url);
  assert.equal(core.messageFor(item, true), `Segue o vídeo com o passo a passo: Tutorial sem assunto - ${url}`);
  assert.equal(core.messageFor(item, true, "  Olá!\r\nSegue o vídeo:\n"), `Olá! Segue o vídeo: Tutorial sem assunto - ${url}`);
  assert.equal(core.messageFor(item, true, "Confira"), `Confira: Tutorial sem assunto - ${url}`);
  assert.equal(core.messageFor(item, true, ""), `Tutorial sem assunto - ${url}`);
  assert.equal(core.messageFor(item, false, "Olá!\nConfira:"), url);
  const multilineTitle = { ...item, displayTitle: "Assunto | Tutorial\r\ncom várias\u2028linhas" };
  assert.equal(core.messageFor(multilineTitle, true, "Confira:"), `Confira: Assunto | Tutorial com várias linhas - ${url}`);
});

test("worker saves individual message preferences and blocks edits from the Opa page", async () => {
  const worker = workerHarness();
  assert.equal((await worker.send({ type: "SV_STATE" })).state.introduction, coreContext().defaultIntroduction);
  const saved = await worker.send({ type: "SV_SET_MESSAGE", introduction: "  Olá!\r\nSegue a orientação:  " });
  assert.equal(saved.ok, true); assert.equal(saved.introduction, "Olá!\nSegue a orientação:");
  assert.equal((await worker.send({ type: "SV_STATE" })).state.introduction, saved.introduction);
  assert.equal((await worker.send({ type: "SV_SET_MESSAGE", introduction: "a".repeat(2001) })).ok, false);
  assert.equal((await worker.send({ type: "SV_SET_MESSAGE", introduction: "alterada" }, `${origin}/chat`, { tab: { id: 1 }, frameId: 0 })).ok, false);
  assert.equal(worker.stored.introduction, saved.introduction);
});

test("options preview and save the introduction as plain text", async () => {
  const page = pageHarness(`${origin}/chat`, source("options.html"));
  try {
    page.run("options.js"); await page.settle();
    const input = page.document.getElementById("message-introduction"); input.value = 'Olá! <img src="x">';
    input.dispatchEvent(new page.window.Event("input"));
    const preview = page.document.getElementById("message-preview");
    assert.ok(preview.textContent.startsWith(input.value + ": ")); assert.equal(preview.querySelector("img"), null);
    assert.ok(preview.textContent.includes(" | "));
    assert.ok(preview.textContent.includes(" - https://drive.google.com/"));
    assert.doesNotMatch(preview.textContent, /[\r\n\u2028\u2029]/);
    page.document.getElementById("message-form").dispatchEvent(new page.window.Event("submit", { cancelable: true })); await page.settle();
    assert.equal((await page.window.SpeedVideosView.send({ type: "SV_STATE" })).state.introduction, input.value);
    assert.match(page.document.getElementById("message-status").textContent, /Mensagem salva/);
    page.document.getElementById("reset-message").click();
    assert.equal(input.value, page.window.SpeedVideosCore.defaultIntroduction);
  } finally { page.close(); }
});

test("chat insertion uses the latest saved custom message with subject, title and link without sending", async () => {
  const page = pageHarness();
  try {
    page.run("content.js"); await page.settle();
    page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button").click(); await page.settle();
    await page.window.SpeedVideosView.send({ type: "SV_SET_MESSAGE", introduction: "Este vídeo pode ajudar:" }); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel").shadowRoot;
    const url = panel.querySelector(".sv-link").href;
    const item = page.window.SpeedVideosCore.validateCatalog(initialCatalog).items.find((entry) => entry.url === url);
    const editor = page.document.getElementById("input_envio_msg"); editor.textContent = "Olá, cliente!";
    let sent = 0; page.document.getElementById("fixture-send").addEventListener("click", () => sent++);
    panel.querySelector(".sv-primary").click(); await page.settle();
    assert.equal(readableText(editor), `Olá, cliente! Este vídeo pode ajudar: ${item.displayTitle} - ${url}`);
    assert.equal(editor.textContent, readableText(editor));
    assert.equal(editor.querySelector("span,br,div"), null);
    assert.equal(sent, 0);
  } finally { page.close(); }
});

const treeIndexPath = process.env.SPEEDVIDEOS_TREE_INDEX || path.join(__dirname, "fixtures", "drive", "index.json");
test("full tree refresh matches the public snapshots and skips excluded folders and files", { skip: !fs.existsSync(treeIndexPath) }, async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    const index = JSON.parse(fs.readFileSync(treeIndexPath, "utf8"));
    for (const area of index) for (const folder of area.folders) {
      page.setFolderHtml(folder.folderId, fs.readFileSync(path.resolve(path.dirname(treeIndexPath), folder.file), "utf8"));
    }
    const result = await page.window.SpeedVideosView.refreshCatalogs();
    assert.equal(result.failed.length, 0);
    for (const [areaId, expected] of [["fiscal", initialCatalog], ["estoque", stockCatalog], ["financeiro", financeCatalog], ["integracoes", integrationsCatalog]]) {
      const catalog = result.state.catalogs[areaId];
      const fixtureArea = index.find((area) => area.areaId === areaId);
      const expectedIds = fixtureArea?.expectedItemIds || expected.items.map((item) => item.id);
      assert.deepEqual([...catalog.items.map((item) => item.id)].sort(), [...expectedIds].sort());
      assert.equal(catalog.ignoredFolders.length, fixtureArea?.ignoredFolders.length ?? expected.ignoredFolders.length);
      assert.ok(catalog.items.every((item) => !/\.pdf$/i.test(item.originalFilename)));
    }
    assert.equal(result.state.catalogs.estoque.folders.length, 6);
    assert.ok(result.state.catalogs.estoque.items.every((item) => !/audio ruim/i.test(item.originalFilename)));
    const requested = new Set(page.requests.filter((request) => request.type === "SV_FETCH_FOLDER").map((request) => request.folderId));
    for (const area of index) for (const ignored of area.ignoredFolders) assert.equal(requested.has(ignored.folderId), false);
  } finally { page.close(); }
});

test("finance catalog preserves all bundled public links from the main root, including all 31 contracts", () => {
  const core = coreContext(); const catalog = core.validateCatalog(financeCatalog, "financeiro");
  assert.equal(catalog.items.length, financeCount); assert.equal(catalog.source.folderId, "1PPy8Ny8J1WQbziEbVLF9JhZBUP1pTEDC");
  assert.equal(catalog.source.name, "2026 Financeiro - Speed Videos Suporte");
  assert.equal(catalog.folders.length, financeCatalog.folders.length); assert.equal(contractItems.length, 31);
  assert.ok(catalog.items.some((entry) => entry.folderPath.split(" / ").length === 4));
  for (let index = 0; index < financeCount; index++) assert.equal(catalog.items[index].url, financeCatalog.items[index].url);
  const item = core.itemFromFile("[Contratos | Descontos] Como configurar o desconto.mp4", "https://drive.google.com/file/d/finance-test/view", "Financeiro");
  assert.equal(item.title, "Como configurar o desconto"); assert.equal(item.topic, "Contratos | Descontos");
  assert.equal(core.messageFor(item, true, "Confira este tutorial:"), "Confira este tutorial: Contratos | Descontos | Como configurar o desconto - https://drive.google.com/file/d/finance-test/view");
  assert.ok(core.search(catalog.items, "descontos").length > 0);
});

test("a version 0.4 installation gains Finance without replacing existing catalogs or personal preferences", async () => {
  const previous = { catalogs: { fiscal: clone(initialCatalog), estoque: clone(stockCatalog) },
    activeArea: "estoque", favorites: [stockCatalog.items[0].id], introduction: "Minha mensagem:", opaOrigin: origin };
  const worker = workerHarness(previous); await worker.lifecycle("onInstalled");
  assert.deepEqual(worker.stored, previous);
  const { state } = await worker.send({ type: "SV_STATE" });
  assert.equal(state.catalogs.financeiro.items.length, financeCount); assert.equal(state.activeArea, "estoque");
  assert.equal(state.introduction, "Minha mensagem:");
  const selected = await worker.send({ type: "SV_SET_AREA", areaId: "financeiro" });
  assert.equal(selected.ok, true); assert.equal(selected.state.catalog.items.length, financeCount);
  await worker.send({ type: "SV_FAVORITE", id: financeCatalog.items[0].id });
  assert.ok(worker.stored.favorites.includes(stockCatalog.items[0].id)); assert.ok(worker.stored.favorites.includes(financeCatalog.items[0].id));
  await worker.send({ type: "SV_SAVE_CATALOG", areaId: "financeiro", catalog: financeCatalog });
  assert.deepEqual(worker.stored.catalogs.fiscal, previous.catalogs.fiscal);
  assert.deepEqual(worker.stored.catalogs.estoque, previous.catalogs.estoque);
});

test("finance can be entirely in subfolders and stays in one flat list with query search limited to that sector", async () => {
  const page = pageHarness(`${origin}/chat`, '<main id="app"></main>');
  try {
    const { state: previous } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    page.setState({ ...previous, catalogs: { ...previous.catalogs,
      financeiro: { ...clone(financeCatalog), items: clone(contractItems), itemCount: 31 } } });
    const rootId = page.window.SpeedVideosCore.areaConfig("financeiro").folderId;
    const query = page.window.SpeedVideosCore.itemFromFile("Query | Cobranças pendentes.webm", "https://drive.google.com/file/d/finance-query/view", "Financeiro");
    page.setFolderHtml(rootId, folderPage([], [
      { id: "finance-contracts", name: "Contratos" }, { id: "finance-queries", name: "Query Builder" }, { id: "finance-skipped", name: "Regravar" }
    ]));
    page.setFolderHtml("finance-contracts", folderPage(contractItems)); page.setFolderHtml("finance-queries", folderPage([query]));
    page.run("popup.js"); await page.settle();
    const sector = page.document.querySelector(".sv-sector-select"); sector.value = "financeiro";
    sector.dispatchEvent(new page.window.Event("change")); await page.settle();
    assert.equal(page.document.querySelectorAll(".sv-card").length, 31);
    assert.equal(page.document.querySelectorAll("select").length, 1);
    assert.equal(page.document.querySelector('select[aria-label="Assunto do vídeo"]'), null);
    page.document.querySelector(".sv-refresh").click(); await page.settle();
    assert.equal(page.document.querySelectorAll(".sv-list > .sv-card").length, 32);
    const input = page.document.querySelector('input[type="search"]'); input.value = "query";
    input.dispatchEvent(new page.window.Event("input"));
    assert.equal(page.document.querySelectorAll(".sv-card").length, 1);
    assert.ok(page.document.querySelector(".sv-link").href.includes("finance-query"));
    const { state } = await page.window.SpeedVideosView.send({ type: "SV_STATE" });
    assert.equal(state.catalogs.financeiro.folders.length, 3); assert.equal(state.catalogs.financeiro.ignoredFolders.length, 1);
    assert.equal(page.requests.some((request) => request.folderId === "finance-skipped"), false);
    assert.match(page.document.querySelector(".sv-status").textContent, /Financeiro: 1 novo vídeo/);
  } finally { page.close(); }
});

test("options offers Finance and refreshes that sector without touching the others", async () => {
  const page = pageHarness(`${origin}/chat`, source("options.html"));
  try {
    page.window.chrome.permissions = { request: async () => true }; page.run("options.js"); await page.settle();
    const sector = page.document.getElementById("catalog-area"); assert.equal(sector.options.length, coreContext().areas.length);
    sector.value = "financeiro"; sector.dispatchEvent(new page.window.Event("change"));
    assert.match(page.document.getElementById("catalog-info").textContent, new RegExp("Financeiro: " + financeCount));
    assert.equal(page.document.getElementById("folder-link").textContent, "2026 Financeiro - Speed Videos Suporte");
    assert.equal(page.document.getElementById("folder-link").href, financeCatalog.source.url);
    page.document.getElementById("update").click(); await page.settle();
    const saved = page.requests.filter((request) => request.type === "SV_SAVE_CATALOG");
    assert.equal(saved.length, 1); assert.equal(saved[0].areaId, "financeiro");
  } finally { page.close(); }
});

function legacyFinanceCatalog() {
  return { ...clone(financeCatalog), source: { name: "Contratos", folderId: legacyFinanceFolderId,
    url: `https://drive.google.com/drive/folders/${legacyFinanceFolderId}` },
    items: clone(contractItems), itemCount: 31,
    folders: [{ folderId: legacyFinanceFolderId, path: "Financeiro" }], ignoredFolders: [] };
}
function legacyFinanceStorage() {
  return { catalogs: { fiscal: clone(initialCatalog), estoque: clone(stockCatalog), financeiro: legacyFinanceCatalog() },
    favorites: [initialCatalog.items[0].id, stockCatalog.items[0].id, contractItems[0].id],
    activeArea: "financeiro", introduction: "Minha orientação personalizada:", opaOrigin: origin,
    lastSyncByArea: { fiscal: "2026-10-07T10:00:00Z", estoque: "2026-10-07T11:00:00Z", financeiro: "2026-10-08T10:00:00Z" } };
}

test("version 0.5 cached Finance remains readable before lifecycle migration without changing stored preferences", async () => {
  const previous = legacyFinanceStorage(); const worker = workerHarness(previous);
  const response = await worker.send({ type: "SV_STATE" });
  assert.equal(response.ok, true);
  const state = response.state;
  assert.equal(state.catalog.source.folderId, financeCatalog.source.folderId);
  assert.equal(state.catalog.itemCount, financeCount); assert.equal(state.lastSync, null);
  assert.equal(state.activeArea, "financeiro"); assert.equal(state.introduction, previous.introduction);
  assert.deepEqual([...state.favorites], previous.favorites);
  assert.equal(state.lastSyncByArea.fiscal, previous.lastSyncByArea.fiscal);
  assert.equal(state.lastSyncByArea.estoque, previous.lastSyncByArea.estoque);
  assert.ok(state.favorites.every((id) => Object.values(state.catalogs).some((catalog) => catalog.items.some((item) => item.id === id))));
  assert.deepEqual(worker.stored, previous); assert.equal(worker.network.length, 0);
});

test("updating version 0.5 replaces only the contracts catalog and its sync date, preserving an explicit disable", async () => {
  const previous = legacyFinanceStorage(); previous.opaOrigin = "";
  const worker = workerHarness(previous); await worker.lifecycle("onInstalled");
  const expected = clone(previous); expected.catalogs.financeiro = clone(financeCatalog); expected.lastSyncByArea.financeiro = null;
  assert.deepEqual(worker.stored, expected);
  assert.equal(worker.registered.size, 0); assert.equal(worker.injections.length, 0);
  assert.equal(worker.permissionRequests.length, 0); assert.equal(worker.network.length, 0);
  const state = (await worker.send({ type: "SV_STATE" })).state;
  assert.equal(state.catalog.itemCount, financeCount); assert.equal(state.opaOrigin, "");
});

test("startup migrates old Finance once and preserves later full-root updates on the next startup", async () => {
  const previous = legacyFinanceStorage(); const worker = workerHarness(previous);
  await worker.lifecycle("onStartup");
  assert.equal(worker.stored.catalogs.financeiro.source.folderId, financeCatalog.source.folderId);
  assert.equal(worker.stored.catalogs.financeiro.itemCount, financeCount);
  const updated = withNewVideo(financeCatalog, "financeiro");
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: "financeiro", catalog: updated })).ok, true);
  const saved = clone(worker.stored); await worker.lifecycle("onStartup");
  assert.deepEqual(worker.stored, saved);
  assert.equal(worker.stored.catalogs.financeiro.itemCount, financeCount + 1);
  assert.deepEqual(worker.stored.favorites, previous.favorites); assert.equal(worker.stored.introduction, previous.introduction);
  assert.equal(worker.injections.length, 0); assert.equal(worker.network.length, 0);
});

test("Finance refresh starts at the main folder, permits Contracts only after discovery and rejects obsolete catalog saves", async () => {
  const worker = workerHarness(); worker.allowed.add("https://drive.google.com/*");
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "financeiro", folderId: legacyFinanceFolderId })).ok, false);
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview", text: async () => folderPage([], [
    { id: legacyFinanceFolderId, name: "Contratos" }
  ]) }, financeCatalog.source.folderId);
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview", text: async () => folderPage(contractItems) }, legacyFinanceFolderId);
  const scan = await worker.send({ type: "SV_FETCH_FOLDER", areaId: "financeiro" });
  assert.equal(scan.ok, true);
  assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: "financeiro", folderId: legacyFinanceFolderId, scanId: scan.scanId })).ok, true);
  assert.deepEqual(worker.network.map((request) => new URL(request.url).searchParams.get("id")), [financeCatalog.source.folderId, legacyFinanceFolderId]);
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: "financeiro", catalog: legacyFinanceCatalog() })).ok, false);
  const unrelated = clone(financeCatalog); unrelated.source.folderId = "unrelated-finance-folder";
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: "financeiro", catalog: unrelated })).ok, false);
  assert.equal(worker.stored.catalogs, undefined);
});

function connectedPage(worker, html = '<main id="app"></main>', inChat = false) {
  const page = pageHarness(origin + "/chat", html);
  page.window.chrome.runtime.sendMessage = (message) => {
    page.requests.push(message);
    return worker.send(message, inChat ? origin + "/chat" : extensionBase + "popup.html",
      inChat ? { tab: { id: 1 }, frameId: 0 } : {});
  };
  page.window.chrome.storage.onChanged = worker.storageChanges;
  page.window.chrome.storage.local = worker.storageLocal;
  page.window.chrome.permissions = { request: async () => (await worker.send({ type: "SV_REQUEST_DRIVE" })).granted };
  return page;
}

test("video insertion remembers the format between chat openings and shares it with the popup", async () => {
  const worker = workerHarness({ introduction: "Confira:" });
  const write = Promise.withResolvers();
  const save = worker.storageLocal.set;
  worker.storageLocal.set = async (values) => {
    if (values.includeTitle === false) await write.promise;
    return save(values);
  };
  const page = connectedPage(worker, fixture, true);
  const popup = connectedPage(worker);
  const checkbox = (root) => root.querySelector(".sv-controls > .sv-check > input");
  try {
    page.run("content.js"); await page.settle();
    const trigger = page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button");
    const panel = () => page.document.getElementById("opa-speedvideos-panel")?.shadowRoot;
    trigger.click(); await page.settle();
    assert.equal(checkbox(panel()).checked, true);

    const url = panel().querySelector(".sv-link").href;
    checkbox(panel()).click();
    panel().querySelector(".sv-primary").click();
    assert.equal(panel(), undefined);
    assert.equal(page.document.getElementById("input_envio_msg").textContent, url);
    trigger.click(); await page.settle();
    assert.notEqual(panel() && checkbox(panel()).checked, true);
    write.resolve(); await page.settle();
    assert.equal(checkbox(panel()).checked, false);
    assert.equal(worker.stored.includeTitle, false);
    const restarted = workerHarness(worker.stored);
    assert.equal((await restarted.send({ type: "SV_STATE" })).state.includeTitle, false);

    popup.run("popup.js"); await popup.settle();
    assert.equal(checkbox(popup.document).checked, false);
    checkbox(popup.document).click(); await popup.settle();
    assert.equal(checkbox(panel()).checked, true);
    trigger.click();
    trigger.click(); await page.settle();
    assert.equal(checkbox(panel()).checked, true);
    assert.equal(worker.stored.includeTitle, true);
  } finally { write.resolve(); page.close(); popup.close(); }
});

function setPublicPage(worker, folderId, items = [], folders = []) {
  worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview",
    text: async () => folderPage(items, folders) }, folderId);
}
function personalVideo(id = "personal-video", name = "Assunto | Tutorial do mês.mp4") {
  return coreContext().itemFromFile(name, "https://drive.google.com/file/d/" + id + "/view", "Materiais do mês");
}
async function addFixtureFolder(worker, page, id = "monthly-folder", label = "Materiais do mês") {
  setPublicPage(worker, id, [personalVideo()]);
  return page.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/" + id, label);
}

test("personal folder URLs accept common Drive forms and reject file links, foreign hosts and credentials", () => {
  const core = coreContext();
  for (const link of ["https://drive.google.com/drive/folders/monthly-folder?usp=sharing",
    "https://drive.google.com/drive/u/0/folders/monthly-folder/"]) {
    const folder = core.personalFolderFromUrl(link, "  Outubro  ");
    assert.equal(folder.id, "personal-monthly-folder"); assert.equal(folder.label, "Outubro");
    assert.equal(folder.folderUrl, "https://drive.google.com/drive/folders/monthly-folder");
  }
  for (const link of ["javascript:alert(1)", "http://drive.google.com/drive/folders/no",
    "https://drive.google.com.evil.test/drive/folders/no", "https://user:pass@drive.google.com/drive/folders/no",
    "https://drive.google.com:8443/drive/folders/no", "https://drive.google.com/file/d/no/view",
    "https://drive.google.com/drive/folders/a/another"]) assert.throws(() => core.personalFolderFromUrl(link));
  assert.throws(() => core.personalFolderFromUrl("https://drive.google.com/drive/folders/monthly-folder", "a".repeat(101)));
});

test("adding a personal folder scans descendants, ignores review branches, deduplicates and stays local", async () => {
  const previous = { catalogs: { fiscal: initialCatalog, estoque: stockCatalog, financeiro: financeCatalog },
    favorites: [initialCatalog.items[0].id], introduction: "Meu texto:", opaOrigin: "" };
  const worker = workerHarness(previous); const page = connectedPage(worker);
  try {
    const first = personalVideo(), second = personalVideo("personal-second", "Query | Consulta específica.mp4");
    setPublicPage(worker, "monthly-folder", [first], [
      { id: "monthly-child", name: "Relatórios" }, { id: "monthly-skip", name: "FORA DE CONTEXTO" } ]);
    setPublicPage(worker, "monthly-child", [first, second], [
      { id: "monthly-folder", name: "Voltar" }, { id: "monthly-regravar", name: "Regrávar - antigos" } ]);
    const result = await page.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/monthly-folder", "Outubro");
    assert.equal(result.state.activeArea, "personal-monthly-folder");
    assert.equal(result.state.catalog.items.length, 2); assert.equal(result.state.catalog.folders.length, 2);
    assert.equal(result.state.catalog.ignoredFolders.length, 2); assert.equal(result.state.areas.length, coreContext().areas.length + 1);
    assert.ok(page.window.SpeedVideosCore.search(result.state.catalog.items, "relatorios").some((item) => item.id === second.id));
    assert.deepEqual(worker.stored.catalogs.fiscal, previous.catalogs.fiscal);
    assert.deepEqual(worker.stored.catalogs.estoque, previous.catalogs.estoque);
    assert.deepEqual(worker.stored.catalogs.financeiro, previous.catalogs.financeiro);
    assert.equal(result.state.introduction, previous.introduction); assert.equal(result.state.opaOrigin, "");
    assert.equal(worker.network.length, 2);
    assert.ok(worker.network.every((request) => request.options.credentials === "omit"));
    const otherUser = (await workerHarness().send({ type: "SV_STATE" })).state;
    assert.equal(otherUser.personalFolders.length, 0); assert.equal(otherUser.areas.length, coreContext().areas.length);
  } finally { page.close(); }
});

test("duplicate personal folders and fixed sector roots are rejected before another request", async () => {
  const worker = workerHarness(); const page = connectedPage(worker);
  try {
    await addFixtureFolder(worker, page);
    const requestsBefore = worker.network.length;
    await assert.rejects(page.window.SpeedVideosView.addPersonalFolder(
      "https://drive.google.com/drive/u/2/folders/monthly-folder?usp=sharing", "Outro nome"), /já está/);
    await assert.rejects(page.window.SpeedVideosView.addPersonalFolder(initialCatalog.source.url, "Meu fiscal"), /já está/);
    assert.equal(worker.network.length, requestsBefore); assert.equal(worker.stored.personalFolders.length, 1);
  } finally { page.close(); }
});

test("failed login or required descendant does not partially add a personal folder", async () => {
  const worker = workerHarness({ favorites: [initialCatalog.items[0].id], introduction: "Olá:" });
  const page = connectedPage(worker);
  try {
    worker.setFolderResponse({ ok: true, url: "https://accounts.google.com/login", text: async () => "<h1>Login</h1>" }, "private-folder");
    await assert.rejects(page.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/private-folder", "Privada"), /não respondeu/);
    setPublicPage(worker, "monthly-folder", [personalVideo()], [{ id: "private-child", name: "Necessária" }]);
    await assert.rejects(page.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/monthly-folder", "Outubro"), /private|Necessária|não respondeu/);
    assert.equal(worker.stored.personalFolders, undefined); assert.equal(worker.stored.catalogs, undefined);
    assert.equal(worker.stored.activeArea, undefined); assert.equal(worker.stored.introduction, "Olá:");
    assert.deepEqual(worker.stored.favorites, [initialCatalog.items[0].id]);
  } finally { page.close(); }
});

test("refused permission and invalid links make no Drive requests or personal writes", async () => {
  const worker = workerHarness(); const page = connectedPage(worker); worker.setPermissionGranted(false);
  try {
    await assert.rejects(page.window.SpeedVideosView.addPersonalFolder("https://example.com/drive/folders/monthly-folder", "Mês"), /link de pasta/);
    assert.equal(worker.permissionRequests.length, 0);
    await assert.rejects(page.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/monthly-folder", "Mês"), /não foi permitida/);
    assert.equal(worker.network.length, 0); assert.deepEqual(worker.stored, {});
  } finally { page.close(); }
});

test("accessible empty personal folders can be saved and populated on a later refresh", async () => {
  const worker = workerHarness(); const page = connectedPage(worker);
  try {
    setPublicPage(worker, "empty-personal");
    let result = await page.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/empty-personal", "Vazia");
    assert.equal(result.state.catalog.items.length, 0);
    setPublicPage(worker, "empty-personal", [personalVideo()]);
    const catalog = await page.window.SpeedVideosView.readCatalogTree(result.state.personalFolders[0]);
    result = await worker.send({ type: "SV_SAVE_CATALOG", areaId: catalog.areaId, catalog, scanId: catalog.scanId });
    assert.equal(result.ok, true); assert.equal(result.state.catalog.items.length, 1);
  } finally { page.close(); }
});

test("refresh includes personal folders, discovers additions and preserves them when a later response fails", async () => {
  const worker = workerHarness(); const page = connectedPage(worker);
  try {
    const added = await addFixtureFolder(worker, page);
    await worker.send({ type: "SV_FAVORITE", id: "personal-video" });
    for (const area of coreContext().areas) setPublicPage(worker, area.folderId, [initialCatalog.items[0]]);
    setPublicPage(worker, "monthly-folder", [personalVideo(), personalVideo("monthly-new", "Extra | Novo tutorial.mp4")]);
    let result = await page.window.SpeedVideosView.refreshCatalogs();
    const personal = result.updated.find((area) => area.areaId === added.state.activeArea);
    assert.equal(personal.added, 1); assert.equal(personal.total, 2); assert.equal(result.failed.length, 0);
    assert.equal(result.state.activeArea, added.state.activeArea); assert.ok(result.state.favorites.includes("personal-video"));
    const saved = clone(worker.stored.catalogs[added.state.activeArea]);
    worker.setFolderResponse({ ok: false, url: "https://drive.google.com/embeddedfolderview", text: async () => "" }, "monthly-folder");
    result = await page.window.SpeedVideosView.refreshCatalogs();
    assert.equal(result.failed.length, 1); assert.equal(result.failed[0].areaId, added.state.activeArea);
    assert.deepEqual(worker.stored.catalogs[added.state.activeArea], saved);
    assert.equal(result.updated.length, coreContext().areas.length);
  } finally { page.close(); }
});

test("removing the selected folder removes its cached data, returns to Fiscal and stops future requests", async () => {
  const worker = workerHarness({ favorites: [initialCatalog.items[0].id], introduction: "Meu texto:" });
  const page = connectedPage(worker);
  try {
    const added = await addFixtureFolder(worker, page);
    await worker.send({ type: "SV_FAVORITE", id: "personal-video" });
    const removed = await worker.send({ type: "SV_REMOVE_FOLDER", areaId: added.state.activeArea });
    assert.equal(removed.ok, true); assert.equal(removed.state.personalFolders.length, 0);
    assert.equal(removed.state.activeArea, "fiscal");
    assert.equal(worker.stored.catalogs[added.state.activeArea], undefined);
    assert.equal(worker.stored.lastSyncByArea[added.state.activeArea], undefined);
    assert.equal(removed.state.introduction, "Meu texto:"); assert.ok(removed.state.favorites.includes("personal-video"));
    for (const area of coreContext().areas) setPublicPage(worker, area.folderId, [initialCatalog.items[0]]);
    const before = worker.network.length;
    await page.window.SpeedVideosView.refreshCatalogs();
    assert.equal(worker.network.slice(before).some((request) => new URL(request.url).searchParams.get("id") === "monthly-folder"), false);
    assert.equal((await worker.send({ type: "SV_REMOVE_FOLDER", areaId: "fiscal" })).ok, false);
    assert.equal((await worker.send({ type: "SV_SET_AREA", areaId: added.state.activeArea })).ok, false);
  } finally { page.close(); }
});

test("removing an unselected personal folder retains the selected sector and rejects stale saves", async () => {
  const worker = workerHarness(); const page = connectedPage(worker);
  try {
    const added = await addFixtureFolder(worker, page);
    const area = added.state.personalFolders[0];
    const stale = await page.window.SpeedVideosView.readCatalogTree(area);
    await worker.send({ type: "SV_SET_AREA", areaId: "estoque" });
    await worker.send({ type: "SV_REMOVE_FOLDER", areaId: area.id });
    assert.equal((await worker.send({ type: "SV_STATE" })).state.activeArea, "estoque");
    const result = await worker.send({ type: "SV_SAVE_CATALOG", areaId: area.id, catalog: stale, scanId: stale.scanId });
    assert.equal(result.ok, false); assert.equal(worker.stored.catalogs[area.id], undefined);
    const fresh = await addFixtureFolder(worker, page);
    assert.equal(fresh.state.favorites.length, 0);
    assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: area.id, catalog: stale, scanId: stale.scanId })).ok, false);
    assert.equal(worker.stored.catalogs[area.id].items.length, 1);
  } finally { page.close(); }
});

test("personal scans reject arbitrary descendants, mismatched roots and forged add requests", async () => {
  const worker = workerHarness(); worker.allowed.add("https://drive.google.com/*");
  const core = coreContext(); const folder = core.personalFolderFromUrl("https://drive.google.com/drive/folders/monthly-folder", "Mês");
  setPublicPage(worker, "monthly-folder", [personalVideo()], [{ id: "ignored-child", name: "Regravar" }]);
  const scan = await worker.send({ type: "SV_FETCH_FOLDER", areaId: folder.id, personalFolder: folder });
  assert.equal(scan.ok, true);
  for (const child of ["unknown-child", "ignored-child"]) {
    assert.equal((await worker.send({ type: "SV_FETCH_FOLDER", areaId: folder.id, personalFolder: folder,
      folderId: child, scanId: scan.scanId })).ok, false);
  }
  const catalog = core.catalogFromTree([personalVideo()], folder);
  assert.equal((await worker.send({ type: "SV_ADD_FOLDER", folder, catalog, scanId: "forged" })).ok, false);
  const wrong = clone(catalog); wrong.source.folderId = "another-root";
  assert.equal((await worker.send({ type: "SV_ADD_FOLDER", folder, catalog: wrong, scanId: scan.scanId })).ok, false);
  assert.equal(worker.stored.personalFolders, undefined); assert.equal(worker.network.length, 1);
});

test("personal folder changes are rejected from unrelated origins, frames and a disabled chat", async () => {
  const worker = workerHarness({ opaOrigin: "" });
  const folder = coreContext().personalFolderFromUrl("https://drive.google.com/drive/folders/monthly-folder", "Mês");
  const messages = [{ type: "SV_FETCH_FOLDER", areaId: folder.id, personalFolder: folder },
    { type: "SV_ADD_FOLDER", folder }, { type: "SV_REMOVE_FOLDER", areaId: folder.id }];
  for (const message of messages) {
    assert.equal((await worker.send(message, "https://other.example/", { tab: { id: 1 }, frameId: 0 })).ok, false);
    assert.equal((await worker.send(message, origin + "/chat", { tab: { id: 1 }, frameId: 1 })).ok, false);
    assert.equal((await worker.send(message, origin + "/chat", { tab: { id: 1 }, frameId: 0 })).ok, false);
  }
  assert.equal(worker.network.length, 0); assert.equal(worker.stored.personalFolders, undefined);
});

test("personal catalogs, favorites and selection survive extension startup and an update", async () => {
  const worker = workerHarness({ introduction: "Minha mensagem:" }); const page = connectedPage(worker);
  try {
    const added = await addFixtureFolder(worker, page);
    await worker.send({ type: "SV_FAVORITE", id: "personal-video" });
    const restarted = workerHarness(worker.stored);
    await restarted.lifecycle("onInstalled"); await restarted.lifecycle("onStartup");
    const state = (await restarted.send({ type: "SV_STATE" })).state;
    assert.equal(state.personalFolders.length, 1); assert.equal(state.activeArea, added.state.activeArea);
    assert.equal(state.catalog.items.length, 1); assert.equal(state.introduction, "Minha mensagem:");
    assert.ok(state.favorites.includes("personal-video")); assert.equal(restarted.network.length, 0);
  } finally { page.close(); }
});

test("popup form adds a named folder, switches to it, copies its link and removes it", async () => {
  const worker = workerHarness(); const page = connectedPage(worker);
  try {
    setPublicPage(worker, "monthly-folder", [personalVideo()]);
    let copied; page.window.navigator.clipboard = { writeText: async (text) => { copied = text; } };
    page.run("popup.js"); await page.settle();
    assert.equal(page.document.querySelector(".sv-personal").open, false);
    page.document.querySelector(".sv-personal").open = true;
    page.document.querySelector('input[type="url"]').value = "https://drive.google.com/drive/folders/monthly-folder";
    page.document.querySelector('input[type="text"]').value = "Outubro";
    page.document.querySelector(".sv-folder-form").dispatchEvent(new page.window.Event("submit", { cancelable: true }));
    await page.settle(); await page.settle();
    const select = page.document.querySelector(".sv-sector-select");
    assert.equal(select.value, "personal-monthly-folder"); assert.equal(select.options.length, coreContext().areas.length + 1);
    assert.equal(select.querySelector('optgroup[label="Pastas pessoais"]').querySelectorAll("option").length, 1);
    assert.equal(page.document.querySelectorAll(".sv-card").length, 1);
    assert.match(page.document.querySelector(".sv-status").textContent, /adicionada/);
    [...page.document.querySelectorAll(".sv-card button")].find((button) => button.textContent === "Copiar link").click();
    await page.settle(); assert.equal(copied, personalVideo().url);
    page.document.querySelector(".sv-personal").open = true;
    page.document.querySelector(".sv-remove-folder").click(); await page.settle();
    assert.equal(select.options.length, coreContext().areas.length); assert.equal(select.value, "fiscal");
    assert.match(page.document.querySelector(".sv-status").textContent, /removida/);
    assert.equal(worker.stored.personalFolders.length, 0);
  } finally { page.close(); }
});

test("personal folder titles are rendered as text and chat insertion keeps the draft and individual message", async () => {
  const worker = workerHarness({ introduction: "Veja este vídeo:" }); const popup = connectedPage(worker);
  const page = connectedPage(worker, fixture, true);
  try {
    await addFixtureFolder(worker, popup, "monthly-folder", 'Outubro <img src="x">');
    page.run("content.js"); await page.settle();
    page.document.getElementById("opa-speedvideos-trigger").shadowRoot.querySelector("button").click(); await page.settle();
    const panel = page.document.getElementById("opa-speedvideos-panel").shadowRoot;
    assert.equal(panel.querySelector("img"), null);
    assert.ok(panel.querySelector(".sv-sector-select").selectedOptions[0].textContent.includes('<img src="x">'));
    const editor = page.document.getElementById("input_envio_msg"); editor.textContent = "Olá!";
    let sent = 0; page.document.getElementById("fixture-send").addEventListener("click", () => sent++);
    panel.querySelector(".sv-card .sv-primary").click(); await page.settle();
    assert.equal(readableText(editor), "Olá! Veja este vídeo: Assunto | Tutorial do mês - " + personalVideo().url);
    assert.equal(sent, 0);
  } finally { popup.close(); page.close(); }
});

test("options starts on a personal catalog and refreshes it without replacing fixed sectors", async () => {
  const worker = workerHarness(); const popup = connectedPage(worker); let page;
  try {
    await addFixtureFolder(worker, popup);
    page = connectedPage(worker, source("options.html")); page.run("options.js"); await page.settle();
    assert.equal(page.document.getElementById("catalog-area").value, "personal-monthly-folder");
    assert.match(page.document.getElementById("catalog-info").textContent, /1 vídeos/);
    setPublicPage(worker, "monthly-folder", [personalVideo(), personalVideo("another-video")]);
    page.document.getElementById("update").click(); await page.settle(); await page.settle();
    assert.equal(worker.stored.catalogs["personal-monthly-folder"].items.length, 2);
    assert.equal(worker.stored.catalogs.fiscal, undefined); assert.equal(worker.stored.catalogs.estoque, undefined);
    assert.match(page.document.getElementById("update-status").textContent, /atualizado: 2 vídeos/);
  } finally { popup.close(); page?.close(); }
});

test("Integrations is the fourth bundled sector with all eligible bundled links and an excluded review folder", () => {
  const core = coreContext(); const catalog = core.validateCatalog(integrationsCatalog, "integracoes");
  assert.equal(core.areas.length, 4); assert.equal(core.areas[3].label, "Integrações Gerais");
  assert.equal(catalog.source.folderId, "1XPkYMIMtJJm1B0Wp2PMLwx5Wa_vYZ_LK");
  assert.equal(catalog.items.length, integrationsCount); assert.equal(catalog.folders.length, 1);
  assert.equal(catalog.ignoredFolders.length, 1);
  assert.ok(core.isIgnoredFolder(catalog.ignoredFolders[0].name));
  for (let i = 0; i < catalog.items.length; i++) assert.equal(catalog.items[i].url, integrationsCatalog.items[i].url);
  for (const query of ["api", "sva", "central assinante", "webhooks"]) assert.ok(core.search(catalog.items, query).length > 0, query);
  assert.throws(() => core.validateCatalog(initialCatalog, "integracoes"), /não corresponde/);
});

test("arrow and pipe date prefixes become clean Integration subjects and retain the complete title", () => {
  const core = coreContext(); const link = "https://drive.google.com/file/d/integration-example/view";
  for (const name of ["➡ | 07/10/2026 | Integrações | SVA | Configurar serviço.mp4",
    "➡️ |07/10/2026 | Integrações | SVA | Configurar serviço.mp4",
    "| 07/10/2026 | Integrações | SVA | Configurar serviço.mp4"]) {
    const item = core.itemFromFile(name, link, "Integrações Gerais");
    assert.equal(item.topic, "Integrações"); assert.equal(item.title, "SVA | Configurar serviço");
    assert.equal(item.dateInFilename, "2026-10-07"); assert.equal(item.originalFilename, name);
    assert.equal(core.messageFor(item, true, "Segue o tutorial:"), "Segue o tutorial: Integrações | SVA | Configurar serviço - " + link);
  }
  const api = core.itemFromFile("➡ | 23/04/2025 | API | Como gerar token e URL da API", link, "Integrações Gerais");
  assert.equal(api.topic, "API"); assert.equal(api.title, "Como gerar token e URL da API");
});

function previousPersonalIntegrations(items = [integrationsCatalog.items[0]]) {
  const core = coreContext();
  const personal = core.personalFolderFromUrl(integrationsCatalog.source.url, "Meus vídeos de integração");
  const other = core.personalFolderFromUrl("https://drive.google.com/drive/folders/unrelated-personal", "Outubro");
  const catalog = core.catalogFromTree(items.map((item) => ({ ...item, folderId: personal.folderId, folderPath: personal.label })),
    personal, [{ folderId: personal.folderId, path: personal.label }]);
  const otherCatalog = core.catalogFromTree([personalVideo("other-personal-video")], other);
  return { personal, other, stored: { personalFolders: [personal, other],
    catalogs: { fiscal: initialCatalog, estoque: stockCatalog, financeiro: financeCatalog, [personal.id]: catalog, [other.id]: otherCatalog },
    activeArea: personal.id, favorites: [items[0]?.id || "empty-previous-favorite", initialCatalog.items[0].id],
    introduction: "Mensagem da pessoa:", opaOrigin: "",
    lastSyncByArea: { [personal.id]: "2026-10-08T14:00:00Z", [other.id]: "2026-10-08T13:00:00Z" } } };
}

test("a 0.7 installation gains Integrations without modifying its saved catalogs, preferences or personal folders", async () => {
  const old = previousPersonalIntegrations(); delete old.stored.catalogs[old.personal.id];
  old.stored.personalFolders = [old.other]; old.stored.activeArea = old.other.id;
  const worker = workerHarness(old.stored); const previous = clone(old.stored);
  await worker.lifecycle("onInstalled");
  const state = (await worker.send({ type: "SV_STATE" })).state;
  assert.equal(state.catalogs.integracoes.items.length, integrationsCount); assert.equal(state.activeArea, old.other.id);
  assert.equal(state.personalFolders.length, 1); assert.equal(state.opaOrigin, "");
  assert.equal(state.introduction, previous.introduction); assert.deepEqual(worker.stored, previous);
});

test("an existing personal Integration root is promoted before state loads, preserving favorite IDs and other data", async () => {
  const previous = previousPersonalIntegrations(); const worker = workerHarness(previous.stored);
  const response = await worker.send({ type: "SV_STATE" });
  assert.equal(response.ok, true); const state = response.state;
  assert.equal(state.activeArea, "integracoes"); assert.equal(state.catalog.items.length, 1);
  assert.equal(state.catalog.areaId, "integracoes"); assert.equal(state.catalog.source.folderId, previous.personal.folderId);
  assert.equal(state.catalog.items[0].folderPath, "Integrações Gerais");
  assert.equal(state.personalFolders.length, 1); assert.equal(state.personalFolders[0].id, previous.other.id);
  assert.equal(worker.stored.catalogs[previous.personal.id], undefined);
  assert.equal(worker.stored.lastSyncByArea[previous.personal.id], undefined);
  assert.equal(state.lastSyncByArea.integracoes, "2026-10-08T14:00:00Z");
  assert.equal(state.opaOrigin, ""); assert.equal(state.introduction, previous.stored.introduction);
  assert.deepEqual(worker.stored.favorites, previous.stored.favorites);
  assert.deepEqual(worker.stored.catalogs.fiscal, previous.stored.catalogs.fiscal);
  assert.deepEqual(worker.stored.catalogs[previous.other.id], clone(previous.stored.catalogs[previous.other.id]));
  assert.equal(worker.network.length, 0); assert.equal(worker.permissionRequests.length, 0);
  await worker.lifecycle("onInstalled"); await worker.lifecycle("onStartup");
  assert.equal((await worker.send({ type: "SV_STATE" })).state.catalogs.integracoes.items.length, 1);
});

test("promotion retains an existing fixed Integration catalog and uses the bundle for an empty personal cache", async () => {
  const previous = previousPersonalIntegrations(); previous.stored.catalogs.integracoes = clone(integrationsCatalog);
  previous.stored.lastSyncByArea.integracoes = "2026-10-08T15:00:00Z";
  const worker = workerHarness(previous.stored); await worker.lifecycle("onInstalled");
  assert.equal(worker.stored.catalogs.integracoes.items.length, integrationsCount);
  assert.equal(worker.stored.lastSyncByArea.integracoes, "2026-10-08T15:00:00Z");
  const empty = previousPersonalIntegrations([]); const emptyWorker = workerHarness(empty.stored);
  assert.equal((await emptyWorker.send({ type: "SV_STATE" })).state.catalog.items.length, integrationsCount);
  assert.equal(emptyWorker.stored.lastSyncByArea.integracoes, null);
  assert.equal(emptyWorker.stored.personalFolders.length, 1);
});

test("Integration refresh discovers a new video, excludes the review folder and shows clean insertion in the popup", async () => {
  const worker = workerHarness({ introduction: "Confira:", favorites: [integrationsCatalog.items[0].id] });
  const page = connectedPage(worker);
  try {
    const area = coreContext().areaConfig("integracoes");
    const newItem = coreContext().itemFromFile("➡ | 08/10/2026 | API | Novo tutorial.mp4",
      "https://drive.google.com/file/d/new-integration-video/view", area.label);
    setPublicPage(worker, area.folderId, [...integrationsCatalog.items, newItem],
      [{ id: integrationsCatalog.ignoredFolders[0].folderId, name: integrationsCatalog.ignoredFolders[0].name }]);
    await worker.send({ type: "SV_REQUEST_DRIVE" });
    const catalog = await page.window.SpeedVideosView.readCatalogTree(area);
    assert.equal(catalog.items.length, integrationsCount + 1); assert.equal(catalog.ignoredFolders.length, 1);
    assert.equal(worker.network.length, 1);
    const saved = await worker.send({ type: "SV_SAVE_CATALOG", areaId: area.id, catalog, scanId: catalog.scanId });
    assert.equal(saved.ok, true); assert.equal(worker.stored.catalogs.fiscal, undefined);
    await worker.send({ type: "SV_SET_AREA", areaId: "integracoes" });
    page.run("popup.js"); await page.settle();
    assert.equal(page.document.querySelector(".sv-sector-select").value, "integracoes");
    const search = page.document.querySelector('input[type="search"]'); search.value = "novo tutorial";
    search.dispatchEvent(new page.window.Event("input")); assert.equal(page.document.querySelectorAll(".sv-card").length, 1);
    page.document.querySelector(".sv-card .sv-primary").click(); await page.settle();
    const inserted = page.requests.findLast((request) => request.type === "SV_INSERT");
    assert.equal(inserted.text, "Confira: API | Novo tutorial - " + newItem.url);
    assert.ok(saved.state.favorites.includes(integrationsCatalog.items[0].id));
  } finally { page.close(); }
});

test("compact and separated calendar dates are removed from titles without removing ordinary numbers", () => {
  const core = coreContext(), url = "https://drive.google.com/file/d/date-example/view";
  for (const name of ["20102026 - Tipo documento | Cadastro.mp4", "20/10/2026 - Tipo documento | Cadastro.mp4",
    "20 / 10 / 2026 - Tipo documento | Cadastro.mp4", "Tipo documento | Cadastro - 20102026.mp4",
    "Tipo documento | Cadastro (20102026).mp4", "Cópia de 20102026-Tipo documento | Cadastro.mp4"]) {
    const item = core.itemFromFile(name, url);
    assert.equal(item.displayTitle, "Tipo de documento | Cadastro", name);
    assert.equal(item.dateInFilename, "2026-10-20");
    assert.equal(item.originalFilename, name); assert.equal(item.url, url);
  }
  assert.equal(core.itemFromFile("29022024 - Tutorial.mp4", url).dateInFilename, "2024-02-29");
  for (const name of ["29022025 - Tutorial.mp4", "31022026 - Tutorial.mp4", "20261020 - Tutorial.mp4",
    "Relatório 201020261.mp4", "NFCom modelo 62 - Porta 8080.mp4", "Código ABC20102026XYZ.mp4"]) {
    const item = core.itemFromFile(name, url);
    assert.equal(item.dateInFilename, null, name);
    assert.equal(item.displayTitle, name.slice(0, -4));
  }
  assert.equal(core.itemFromFile("Relatório - 20102026 - Instalações.webm", url).title, "Relatório - Instalações");
});

test("disposal markers are ignored while deletion tutorials and API DELETE remain searchable", () => {
  const core = coreContext(), url = "https://drive.google.com/file/d/disposal-example/view";
  for (const name of ["Deletar", "DELETAR.mp4", "➡ | DELETAR | Integrações | Vídeo", "[APAGAR] Tutorial.webm",
    "Tutorial - PARA EXCLUIR.mp4", "Remover", "Tutorial | DESCARTAR DEPOIS"]) {
    assert.equal(core.isIgnoredFile(name), true, name);
    assert.equal(core.itemFromFile(name, url), null, name);
  }
  for (const name of ["Como deletar uma renegociação", "Como deletar uma transferência entre contas.webm",
    "Excluir Lote.webm", "[Contas a receber] Localizar boleto Deletado.mp4", "API | Explicando o método DELETE"]) {
    assert.equal(core.isIgnoredFile(name), false, name);
    assert.ok(core.itemFromFile(name, url), name);
  }
  const previous = clone(integrationsCatalog);
  previous.items.push({ id: "disposal-example", originalFilename: "DELETAR", url });
  const cleaned = core.validateCatalog(previous, "integracoes");
  assert.equal(cleaned.items.length, integrationsCount); assert.equal(cleaned.itemCount, integrationsCount);
});

test("catalog-file title corrections survive cached data and a complete Drive refresh", async () => {
  const core = coreContext();
  const previous = clone(stockCatalog); delete previous.titleOverrides;
  previous.items = previous.items.map((item) => ({ ...item, displayTitle: core.itemFromFile(item.originalFilename, item.url, "Estoque").displayTitle }));
  const worker = workerHarness({ catalogs: { estoque: previous }, favorites: [stockCatalog.items[0].id], introduction: "Minha mensagem:" });
  const page = connectedPage(worker);
  try {
    const before = (await worker.send({ type: "SV_STATE" })).state.catalogs.estoque;
    assert.deepEqual(before.items.map((item) => item.displayTitle), stockCatalog.items.map((item) => item.displayTitle));
    for (const area of JSON.parse(source("tests/fixtures/drive/index.json"))) for (const folder of area.folders) {
      worker.setFolderResponse({ ok: true, url: "https://drive.google.com/embeddedfolderview",
        text: async () => fs.readFileSync(path.join(root, "tests/fixtures/drive", folder.file), "utf8") }, folder.folderId);
    }
    await worker.send({ type: "SV_REQUEST_DRIVE" });
    const refreshed = await page.window.SpeedVideosView.readCatalogTree("estoque");
    const saved = await worker.send({ type: "SV_SAVE_CATALOG", areaId: "estoque", catalog: refreshed });
    assert.equal(saved.ok, true);
    const titles = new Map(saved.state.catalogs.estoque.items.map((item) => [item.id, item.displayTitle]));
    for (const item of stockCatalog.items) assert.equal(titles.get(item.id), item.displayTitle, item.id);
    assert.deepEqual(saved.state.favorites, [stockCatalog.items[0].id]);
    assert.equal(saved.state.introduction, "Minha mensagem:");
  } finally { page.close(); }
});

test("user titles take priority over catalog corrections and survive refresh, restart and restoration", async () => {
  const item = stockCatalog.items.find((item) => item.originalFilename === "2. Tipo de documento (1).mp4");
  const worker = workerHarness({ activeArea: "estoque", favorites: [item.id], introduction: "Meu texto:" });
  const custom = "Meu nome 20102026 | Cadastro sem renomear o Drive";
  const edited = await worker.send({ type: "SV_SET_VIDEO_TITLE", id: item.id, title: custom });
  assert.equal(edited.ok, true);
  assert.equal(edited.state.catalog.items.find((entry) => entry.id === item.id).displayTitle, custom);
  const updated = clone(stockCatalog);
  updated.items.find((entry) => entry.id === item.id).originalFilename = "20102026 - Tipo documento | Nome novo no Drive.mp4";
  assert.equal((await worker.send({ type: "SV_SAVE_CATALOG", areaId: "estoque", catalog: updated })).ok, true);
  const restarted = workerHarness(worker.stored);
  await restarted.lifecycle("onStartup");
  const state = (await restarted.send({ type: "SV_STATE" })).state;
  const video = state.catalog.items.find((entry) => entry.id === item.id);
  assert.equal(video.displayTitle, custom); assert.equal(video.hasCustomTitle, true);
  assert.equal(video.originalFilename, "20102026 - Tipo documento | Nome novo no Drive.mp4");
  assert.equal(video.dateInFilename, "2026-10-20"); assert.equal(video.url, item.url);
  assert.equal(coreContext().messageFor(video, true, "Confira:"), `Confira: ${custom} - ${item.url}`);
  assert.equal(coreContext().search(state.catalog.items, "Meu nome 20102026")[0].id, item.id);
  assert.deepEqual(state.favorites, [item.id]); assert.equal(state.introduction, "Meu texto:");
  const restored = await restarted.send({ type: "SV_RESET_VIDEO_TITLE", id: item.id });
  assert.equal(restored.state.catalog.items.find((entry) => entry.id === item.id).displayTitle, "Tipo de documento");
  assert.equal(Object.hasOwn(restarted.stored.videoTitles, item.id), false);
  assert.deepEqual(clone((await workerHarness().send({ type: "SV_STATE" })).state.videoTitles), {});
});

test("personal-folder video titles remain saved through folder refresh", async () => {
  const worker = workerHarness(), page = connectedPage(worker);
  try {
    await addFixtureFolder(worker, page);
    const id = "personal-video", title = "Meu tutorial temporário";
    assert.equal((await worker.send({ type: "SV_SET_VIDEO_TITLE", id, title })).ok, true);
    setPublicPage(worker, "monthly-folder", [personalVideo(id, "20102026 - Assunto | Arquivo novo.webm")]);
    const folder = (await worker.send({ type: "SV_STATE" })).state.personalFolders[0];
    const refreshed = await page.window.SpeedVideosView.readCatalogTree(folder);
    const saved = await worker.send({ type: "SV_SAVE_CATALOG", areaId: folder.id, catalog: refreshed, scanId: refreshed.scanId });
    assert.equal(saved.ok, true); assert.equal(saved.state.catalog.items[0].displayTitle, title);
    const restored = await worker.send({ type: "SV_RESET_VIDEO_TITLE", id });
    assert.equal(restored.state.catalog.items[0].displayTitle, "Assunto | Arquivo novo");
  } finally { page.close(); }
});

test("concurrent title edits, favorite changes and a refresh preserve all preferences", async () => {
  const worker = workerHarness({ introduction: "Meu texto:", opaOrigin: "" });
  const [first, second] = initialCatalog.items;
  const results = await Promise.all([
    worker.send({ type: "SV_SET_VIDEO_TITLE", id: first.id, title: "Primeiro título" }),
    worker.send({ type: "SV_SAVE_CATALOG", areaId: "fiscal", catalog: withNewVideo(initialCatalog, "fiscal") }),
    worker.send({ type: "SV_SET_VIDEO_TITLE", id: second.id, title: "Segundo título" }),
    worker.send({ type: "SV_FAVORITE", id: first.id })
  ]);
  assert.ok(results.every((result) => result.ok));
  const state = (await worker.send({ type: "SV_STATE" })).state;
  assert.equal(state.catalogs.fiscal.items.length, fiscalCount + 1);
  assert.equal(state.videoTitles[first.id], "Primeiro título"); assert.equal(state.videoTitles[second.id], "Segundo título");
  assert.deepEqual(state.favorites, [first.id]); assert.equal(state.introduction, "Meu texto:"); assert.equal(state.opaOrigin, "");
});

test("title edits reject invalid input and calls from the chat page without writing", async () => {
  const worker = workerHarness(), id = initialCatalog.items[0].id;
  for (const title of ["", "   ", "a".repeat(501), 12, null]) {
    assert.equal((await worker.send({ type: "SV_SET_VIDEO_TITLE", id, title })).ok, false);
  }
  assert.equal((await worker.send({ type: "SV_SET_VIDEO_TITLE", id: "missing", title: "Nome" })).ok, false);
  for (const type of ["SV_SET_VIDEO_TITLE", "SV_RESET_VIDEO_TITLE"]) {
    assert.equal((await worker.send({ type, id, title: "Nome" }, `${origin}/chat`, { tab: { id: 1 }, frameId: 0 })).ok, false);
  }
  assert.deepEqual(worker.stored, {}); assert.equal(worker.network.length, 0);
});

test("options selects a folder and video, edits its title and updates an already-open popup", async () => {
  const worker = workerHarness({ activeArea: "estoque" });
  const page = connectedPage(worker, source("options.html")), popup = connectedPage(worker);
  try {
    page.run("options.js"); popup.run("popup.js"); await page.settle();
    const area = page.document.getElementById("video-title-area");
    assert.equal(area.options.length, 4); area.value = "financeiro"; area.dispatchEvent(new page.window.Event("change"));
    assert.equal(page.document.getElementById("video-title-video").options.length, financeCount);
    area.value = "estoque"; area.dispatchEvent(new page.window.Event("change"));
    const videoSelect = page.document.getElementById("video-title-video");
    const item = stockCatalog.items.find((item) => item.originalFilename === "2. Tipo de documento (1).mp4");
    videoSelect.value = item.id; videoSelect.dispatchEvent(new page.window.Event("change"));
    const input = page.document.getElementById("video-title-input"); assert.equal(input.value, "Tipo de documento");
    const title = 'Meu título | <img src="x">'; input.value = title; input.dispatchEvent(new page.window.Event("input"));
    page.document.getElementById("video-title-form").dispatchEvent(new page.window.Event("submit", { cancelable: true }));
    await page.settle(); await page.settle();
    assert.equal(input.value, title); assert.equal(videoSelect.value, item.id);
    assert.equal(videoSelect.selectedOptions[0].textContent, title);
    assert.equal(page.document.querySelector("img"), null);
    assert.match(page.document.getElementById("video-title-status").textContent, /Título salvo/);
    const search = popup.document.querySelector('input[type="search"]'); search.value = "Meu título";
    search.dispatchEvent(new popup.window.Event("input"));
    assert.equal(popup.document.querySelectorAll(".sv-card").length, 1);
    assert.equal(popup.document.querySelector(".sv-card h3").textContent, title);
    assert.equal(popup.document.querySelector("img"), null);
    popup.document.querySelector(".sv-primary").click(); await popup.settle();
    assert.equal(popup.requests.findLast((request) => request.type === "SV_INSERT").text,
      `Segue o vídeo com o passo a passo: ${title} - ${item.url}`);
    page.document.getElementById("reset-video-title").click(); await page.settle(); await page.settle();
    assert.equal(input.value, "Tipo de documento"); assert.equal(page.document.getElementById("reset-video-title").disabled, true);
    assert.equal(Object.hasOwn(worker.stored.videoTitles, item.id), false);
  } finally { page.close(); popup.close(); }
});

test("options retains an unsaved title draft when other titles change and reports invalid input", async () => {
  const worker = workerHarness(), page = connectedPage(worker, source("options.html"));
  try {
    page.run("options.js"); await page.settle();
    const select = page.document.getElementById("video-title-video"), id = select.value;
    const input = page.document.getElementById("video-title-input"); input.value = "Ainda estou editando";
    input.dispatchEvent(new page.window.Event("input"));
    const other = initialCatalog.items.find((item) => item.id !== id);
    await worker.send({ type: "SV_SET_VIDEO_TITLE", id: other.id, title: "Outro título" }); await page.settle();
    assert.equal(input.value, "Ainda estou editando"); assert.equal(select.value, id);
    input.value = ""; input.dispatchEvent(new page.window.Event("input"));
    page.document.getElementById("video-title-form").dispatchEvent(new page.window.Event("submit", { cancelable: true }));
    await page.settle(); await page.settle();
    assert.equal(input.value, ""); assert.equal(Object.hasOwn(worker.stored.videoTitles, id), false);
    assert.match(page.document.getElementById("video-title-status").textContent, /1 a 500/);
  } finally { page.close(); }
});

test("options handles a personal folder with no videos without enabling title actions", async () => {
  const worker = workerHarness(), setup = connectedPage(worker);
  let page;
  try {
    setPublicPage(worker, "empty-edit-folder");
    await setup.window.SpeedVideosView.addPersonalFolder("https://drive.google.com/drive/folders/empty-edit-folder", "Pasta vazia");
    page = connectedPage(worker, source("options.html")); page.run("options.js"); await page.settle();
    assert.equal(page.document.getElementById("video-title-area").value, "personal-empty-edit-folder");
    for (const id of ["video-title-video", "video-title-input", "save-video-title", "reset-video-title"]) {
      assert.equal(page.document.getElementById(id).disabled, true, id);
    }
    assert.match(page.document.getElementById("video-title-video").textContent, /ainda não tem vídeos/);
  } finally { setup.close(); page?.close(); }
});

const todoKey = (id) => "opa-todo/ticket/" + id;
const todoChange = (ticketId, action, value, taskId) => ({ type: "opa-todo/change", ticketId, action, value, taskId });
const combinedFixture = fixture + `<div class="list"><div class="list_dados">
  <div class="chat" data-id="ticket-a"><div class="corpo"><div class="title">Cliente A</div><div class="tags"><span>Tag do Opa A</span></div></div></div>
  <div class="chat" data-id="ticket-b"><div class="corpo"><div class="title">Cliente B</div><div class="tags"><span>Tag do Opa B</span></div></div></div>
</div></div><aside class="dialog_panel" data-id="ticket-a"><div class="tags">Tag da lateral</div><div class="observacao" data-atend-id="ticket-a">Observações</div></aside>`;
function combinedPage(worker) {
  const page = connectedPage(worker, combinedFixture, true);
  page.run("pendencias/settings.js"); page.run("pendencias/content.js"); page.run("content.js");
  return page;
}

test("updating clears the former external-pending attendant selection", async () => {
  const key = "opa-utils/external-agent";
  const worker = workerHarness({ [key]: "former-agent" });
  await worker.lifecycle("onInstalled");
  assert.equal(Object.hasOwn(worker.stored, key), false);
});

test("new Utils installs with four video catalogs, default presets and an empty checklist", async () => {
  const worker = workerHarness(); await worker.lifecycle("onInstalled");
  const todo = await worker.send({ type: "SU_TODO_STATE" });
  assert.equal(todo.ok, true); assert.equal(todo.state.enabled, true);
  assert.equal(todo.state.tickets.length, 0); assert.equal(todo.state.presets.length, 4);
  const videos = (await worker.send({ type: "SV_STATE" })).state;
  assert.equal(Object.keys(videos.catalogs).length, 4);
  assert.equal(Object.values(videos.catalogs).reduce((total, catalog) => total + catalog.items.length, 0), fiscalCount + stockCatalog.items.length + financeCount + integrationsCount);
  assert.equal(source("options.html").includes('id="import-backup"'), false);
});

test("one worker preserves concurrent checklist writes and video preferences across restart", async () => {
  const worker = workerHarness();
  const video = initialCatalog.items[0];
  const actions = Array.from({ length: 12 }, (_, index) => worker.send(todoChange(index % 2 ? "ticket-a" : "ticket-b", "add", "Tarefa " + index)));
  actions.push(worker.send({ type: "SV_FAVORITE", id: video.id }), worker.send({ type: "SV_SET_MESSAGE", introduction: "Veja o passo a passo" }));
  assert.equal((await Promise.all(actions)).every((result) => result.ok), true);
  assert.equal(worker.stored[todoKey("ticket-a")].length, 6); assert.equal(worker.stored[todoKey("ticket-b")].length, 6);
  const first = worker.stored[todoKey("ticket-a")][0];
  assert.equal((await worker.send(todoChange("ticket-a", "complete", true, first.id))).ok, true);
  const restarted = workerHarness(worker.stored);
  assert.equal((await restarted.send({ type: "SU_TODO_STATE" })).state.tickets.flatMap((ticket) => ticket.tasks).filter((task) => task.done).length, 1);
  const state = (await restarted.send({ type: "SV_STATE" })).state;
  assert.deepEqual(clone(state.favorites), [video.id]); assert.equal(state.introduction, "Veja o passo a passo");
});

test("custom quick tags add and remove independently from tasks and video data", async () => {
  const worker = workerHarness({ favorites: [initialCatalog.items[0].id] });
  await worker.send(todoChange("ticket-a", "preset-add", "Conferir XML"));
  const custom = worker.stored["opa-todo/presets"].find((item) => item.label === "Conferir XML");
  assert.ok(custom);
  assert.equal((await worker.send(todoChange("ticket-a", "preset-add", "conferir xml"))).ok, false);
  await worker.send(todoChange("ticket-a", "preset", custom.id));
  await worker.send(todoChange("ticket-a", "preset", custom.id));
  assert.equal(worker.stored[todoKey("ticket-a")].length, 1);
  await worker.send(todoChange("ticket-a", "preset-remove", custom.id));
  assert.equal(worker.stored["opa-todo/presets"].some((item) => item.id === custom.id), false);
  assert.equal(worker.stored[todoKey("ticket-a")][0].label, "Conferir XML");
  await worker.send(todoChange("ticket-a", "remove", undefined, "preset:" + custom.id));
  assert.equal(Object.hasOwn(worker.stored, todoKey("ticket-a")), false);
  assert.deepEqual(worker.stored.favorites, [initialCatalog.items[0].id]);
});

test("checklist writes reject foreign senders and subframes; feature settings require an extension page", async () => {
  const worker = workerHarness();
  for (const [url, details] of [
    ["https://other.example/chat", { tab: { id: 1 }, frameId: 0 }],
    [origin + "/chat", { tab: { id: 1 }, frameId: 1 }],
    [extensionBase + "popup.html", { id: "another-extension" }],
    [origin + "/chat", {}]
  ]) assert.equal((await worker.send(todoChange("ticket-a", "add", "Não salvar"), url, details)).ok, false);
  assert.deepEqual(worker.stored, {});
  assert.equal((await worker.send(todoChange("ticket-a", "add", "Salvar"), origin + "/chat", { tab: { id: 1 }, frameId: 0 })).ok, true);
  assert.equal((await worker.send({ type: "SU_SET_TODO", enabled: false }, origin + "/chat", { tab: { id: 1 }, frameId: 0 })).ok, false);
  assert.equal((await worker.send({ type: "SU_SET_TODO", enabled: "false" })).ok, false);
  assert.equal(worker.stored["opa-utils/todo-enabled"], undefined);
});

test("video insertion and checklist coexist; completing tasks updates two open Opa tabs", async () => {
  const worker = workerHarness(); const page = combinedPage(worker); const other = combinedPage(worker);
  try {
    await page.settle(); await other.settle();
    assert.ok(page.document.getElementById("opa-speedvideos-trigger"));
    assert.equal(page.document.querySelectorAll("#opa-todo-panel").length, 1);
    const input = page.document.querySelector(".opa-todo-input"); input.value = "Analisar XML";
    page.document.querySelector(".opa-todo-form").dispatchEvent(new page.window.Event("submit", { bubbles: true, cancelable: true }));
    await page.settle(); await other.settle();
    for (const tab of [page, other]) {
      assert.equal(tab.document.querySelector('.chat[data-id="ticket-a"] .opa-todo-counter').textContent, "1");
      assert.equal(tab.document.querySelector('.chat[data-id="ticket-a"] .opa-todo-card-task').textContent, "Analisar XML");
      assert.equal(tab.document.querySelector('.chat[data-id="ticket-b"] .opa-todo-card-task'), null);
      assert.equal(tab.document.querySelector(".dialog_panel > .tags").textContent, "Tag da lateral");
    }
    const checkbox = other.document.querySelector(".opa-todo-task input"); checkbox.checked = true;
    checkbox.dispatchEvent(new other.window.Event("change", { bubbles: true }));
    await page.settle(); await other.settle();
    assert.equal(page.document.querySelector(".opa-todo-card-tasks"), null);
    assert.equal(page.document.querySelector(".opa-todo-counter"), null);
    assert.equal(page.document.querySelector('.chat[data-id="ticket-a"] .tags').textContent, "Tag do Opa A");
    page.send({ type: "SV_INSERT", text: "Veja o vídeo: https://drive.google.com/file/d/example/view" });
    assert.match(page.document.getElementById("input_envio_msg").textContent, /Veja o vídeo/);
    assert.equal(worker.stored[todoKey("ticket-a")][0].done, true);
  } finally { page.close(); other.close(); }
});

test("switching the active ticket and recycling a card never carries another ticket's checklist", async () => {
  const worker = workerHarness(); await worker.send(todoChange("ticket-a", "add", "Tarefa A"));
  await worker.send(todoChange("ticket-b", "add", "Tarefa B"));
  const page = combinedPage(worker);
  try {
    await page.settle();
    const sidebar = page.document.querySelector(".dialog_panel");
    sidebar.dataset.id = "ticket-b"; sidebar.querySelector(".observacao").dataset.atendId = "ticket-b";
    await page.settle();
    assert.equal(page.document.querySelector(".opa-todo-task span").textContent, "Tarefa B");
    const card = page.document.querySelector('.chat[data-id="ticket-a"]'); card.dataset.id = "no-tasks";
    await page.settle();
    assert.equal(card.querySelector(".opa-todo-card-tasks"), null);
    page.run("pendencias/content.js");
    assert.equal(page.document.querySelectorAll("#opa-todo-panel").length, 1);
  } finally { page.close(); }
});

test("disabling either feature preserves tasks and keeps the other Opa integration active", async () => {
  const worker = workerHarness(); await worker.send(todoChange("ticket-a", "add", "Manter tarefa"));
  const page = combinedPage(worker);
  try {
    await page.settle();
    await worker.send({ type: "SU_SET_TODO", enabled: false }); await page.settle();
    assert.equal(page.document.querySelector("#opa-todo-panel"), null); assert.equal(page.document.querySelector(".opa-todo-counter"), null);
    assert.ok(page.document.getElementById("opa-speedvideos-trigger")); assert.equal(worker.stored[todoKey("ticket-a")].length, 1);
    await worker.send({ type: "SU_SET_TODO", enabled: true }); await page.settle();
    assert.equal(page.document.querySelectorAll("#opa-todo-panel").length, 1); assert.ok(page.document.querySelector(".opa-todo-counter"));
    await worker.send({ type: "SV_SET_ORIGIN", origin: "" }); await page.settle();
    assert.equal(page.document.getElementById("opa-speedvideos-trigger"), null);
    assert.ok(page.document.getElementById("opa-todo-panel")); assert.equal(worker.stored[todoKey("ticket-a")][0].done, false);
  } finally { page.close(); }
});

test("the checklist popup identifies saved tasks by protocol and completes them by ticket ID", async () => {
  const ticketId = "ticket-a";
  const protocol = "OPA123456789";
  const worker = workerHarness({ [todoKey(ticketId)]: [{ id: "old-task", label: "Concluir pelo menu", done: false }] });
  const chat = connectedPage(worker, `<div data-customer-service-id="${ticketId}">
    <section data-tutorial="chat-panel-information"><p>Protocolo:</p><span id="native-protocol"></span></section>
  </div>`, true);
  const page = connectedPage(worker, source("popup.html"));
  try {
    page.run("popup.js"); page.run("utils-popup.js"); await page.settle();
    page.document.getElementById("tab-todos").click(); await page.settle();
    assert.equal(page.document.getElementById("app").hidden, true);
    assert.match(page.document.getElementById("todo-summary-count").textContent, /1 pendência em 1 atendimento/);
    const heading = () => page.document.querySelector(".todo-summary-card h3").textContent;
    assert.equal(heading(), "Protocolo ainda não identificado");
    assert.doesNotMatch(page.document.getElementById("todo-summary-list").textContent, /ticket-a/);

    chat.run("layout.js"); chat.run("pendencias/settings.js"); chat.run("pendencias/content.js");
    await chat.settle();
    chat.document.getElementById("native-protocol").textContent = protocol;
    await chat.settle(); await page.settle();
    assert.equal(heading(), "Atendimento " + protocol);
    const protocolKey = "opa-todo/protocol/" + ticketId;
    assert.equal(worker.stored[protocolKey], protocol);
    const restarted = workerHarness(worker.stored);
    assert.equal((await restarted.send({ type: "SU_TODO_STATE" })).state.tickets[0].protocol, protocol);

    const checkbox = page.document.querySelector(".todo-summary-task input"); checkbox.checked = true;
    checkbox.dispatchEvent(new page.window.Event("change")); await page.settle();
    assert.equal(worker.stored[todoKey(ticketId)][0].done, true);
    assert.equal(page.document.querySelector(".todo-summary-task"), null);
    const show = page.document.getElementById("show-completed"); show.checked = true; show.dispatchEvent(new page.window.Event("change")); await page.settle();
    assert.equal(page.document.querySelector(".todo-summary-task input").checked, true);
    page.document.getElementById("tab-videos").click();
    assert.equal(page.document.getElementById("app").hidden, false); assert.equal(page.document.getElementById("todo-summary").hidden, true);
    await worker.send(todoChange(ticketId, "remove", undefined, "old-task"));
    assert.equal(Object.hasOwn(worker.stored, todoKey(ticketId)), false);
    assert.equal(Object.hasOwn(worker.stored, protocolKey), false);
  } finally { page.close(); chat.close(); }
});

test("unified options control checklist independently from the video activation", async () => {
  const worker = workerHarness(); const page = connectedPage(worker, source("options.html"));
  try {
    page.run("options.js"); page.run("utils-options.js"); await page.settle();
    assert.equal(page.document.getElementById("enable-todos").disabled, true);
    page.document.getElementById("disable-todos").click(); await page.settle();
    assert.equal(worker.stored["opa-utils/todo-enabled"], false);
    assert.equal((await worker.send({ type: "SV_STATE" })).state.opaOrigin, origin);
    page.document.getElementById("enable-todos").click(); await page.settle();
    assert.equal(worker.stored["opa-utils/todo-enabled"], true);
  } finally { page.close(); }
});

test("template writes share the production worker with video preferences and checklist edits", async () => {
  const worker = workerHarness();
  const video = (await worker.send({ type: "SV_STATE" })).state.catalog.items[0];
  const results = await Promise.all([
    worker.send({ type: "ST_SAVE", template: { name: "Solicitar XML", command: ".xml", text: "Envie o XML.\nObrigado!" } }),
    worker.send({ type: "SV_FAVORITE", id: video.id }),
    worker.send(todoChange("ticket-a", "add", "Validar XML")),
  ]);
  assert.ok(results.every((result) => result.ok));
  assert.equal((await worker.send({ type: "ST_STATE" })).state.items[0].text, "Envie o XML.\nObrigado!");
  assert.ok(worker.stored.favorites.includes(video.id)); assert.equal(worker.stored[todoKey("ticket-a")].length, 1);
  await worker.lifecycle("onStartup");
  assert.equal((await worker.send({ type: "ST_STATE" })).state.items.length, 1);
});
