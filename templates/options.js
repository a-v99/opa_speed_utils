"use strict";
(() => {
  const c = SpeedTemplates;
  const id = (name) => document.getElementById("templates-" + name);
  const fields = { name: id("name"), command: id("command"), text: id("text"), enabled: id("item-enabled") };
  const drafts = new Map();
  let state = { items: [], settings: { ...c.defaults } };
  let active = "new";
  let busy = false;
  let epoch = 0;
  let ready = false;
  function status(text, error = false) { id("status").textContent = text; id("status").dataset.error = String(error); }
  const send = (message) => SpeedVideosView.send(message);
  function newDraft(item) { return { name: item?.name || "", command: item?.command || "", text: item?.text || "", enabled: item?.enabled !== false, revision: item?.revision, dirty: false }; }
  function current() {
    if (!drafts.has(active)) drafts.set(active, newDraft(state.items.find((item) => item.id === active)));
    return drafts.get(active);
  }
  function read() { return { name: fields.name.value, command: fields.command.value, text: fields.text.value, enabled: fields.enabled.checked }; }
  function preview() {
    id("preview").textContent = fields.text.value || "A mensagem aparecerá aqui.";
    id("characters").textContent = fields.text.value.length.toLocaleString("pt-BR") + " caracteres";
  }
  function controls() {
    id("fields").disabled = !ready || busy;
    id("delete").disabled = active === "new" || busy;
    id("duplicate").disabled = !fields.text.value || busy;
    for (const name of ["new", "export", "import"]) id(name).disabled = !ready || busy;
    id("list").querySelectorAll("button").forEach((button) => { button.disabled = busy; });
  }
  function renderList(resetScroll = false) {
    const scroll = resetScroll ? 0 : id("list").scrollTop;
    const visible = c.search(state.items, id("search").value);
    id("count").textContent = state.items.length + (state.items.length === 1 ? " template" : " templates");
    id("list").replaceChildren();
    for (const item of visible) {
      const row = document.createElement("li"); const button = document.createElement("button"); button.type = "button";
      button.className = "template-item"; button.setAttribute("aria-pressed", String(item.id === active)); button.title = item.name + " · " + item.command;
      button.disabled = busy;
      if (!item.enabled) button.dataset.disabled = "true";
      const name = document.createElement("span"); name.textContent = item.name;
      const command = document.createElement("code"); command.textContent = item.command;
      button.append(name, command); button.addEventListener("click", () => { active = item.id; renderEditor(); renderList(); }); row.append(button); id("list").append(row);
    }
    id("empty").hidden = visible.length > 0;
    id("empty").textContent = state.items.length ? "Nenhum template encontrado nesta busca." : "Nenhum template cadastrado. Crie seu primeiro comando ao lado.";
    id("list").scrollTop = scroll;
  }
  function renderEditor(preserveStatus = false) {
    const draft = current();
    for (const name of ["name", "command", "text"]) fields[name].value = draft[name];
    fields.enabled.checked = draft.enabled;
    id("editor-heading").textContent = active === "new" ? "Novo template" : "Editar template";
    id("reset").textContent = active === "new" ? "Limpar rascunho" : "Recarregar salvo";
    controls();
    id("delete-confirm").hidden = true;
    preview();
    if (!preserveStatus) status(draft.dirty ? "Alterações em edição. Clique em Salvar template para aplicar." : "");
  }
  function accept(next) {
    state = next;
    id("enabled").checked = state.settings.enabled; id("trigger").value = state.settings.trigger;
    for (const item of state.items) if (drafts.has(item.id) && !drafts.get(item.id).dirty) drafts.set(item.id, newDraft(item));
    if (active !== "new" && !state.items.some((item) => item.id === active) && !drafts.get(active)?.dirty) active = state.items[0]?.id || "new";
    renderList();
    if (!current().dirty) renderEditor(true);
    else {
      const item = state.items.find((entry) => entry.id === active);
      if (item && item.revision !== current().revision) status("Este template mudou em outra aba. Seu rascunho foi mantido; use Recarregar salvo para conferir a versão atual.", true);
    }
  }
  async function refresh() {
    const currentEpoch = ++epoch;
    const result = await send({ type: "ST_STATE" });
    if (currentEpoch !== epoch) return;
    const first = !ready; ready = true;
    if (first && result.state.items.length && !current().dirty) active = result.state.items[0].id;
    accept(result.state); controls();
  }
  id("form").addEventListener("input", () => {
    const draft = current(); Object.assign(draft, read(), { dirty: true });
    preview(); id("duplicate").disabled = !fields.text.value || busy;
    status("Alterações em edição. Clique em Salvar template para aplicar.");
  });
  id("search").addEventListener("input", () => renderList(true));
  id("new").addEventListener("click", () => { active = "new"; renderEditor(); renderList(); fields.name.focus(); });
  id("reset").addEventListener("click", () => { drafts.delete(active); renderEditor(); renderList(); });
  id("form").addEventListener("submit", async (event) => {
    event.preventDefault(); if (busy || !ready) return;
    const editingId = active; const revision = current().revision;
    busy = true; controls();
    try {
      const template = c.input(read());
      const conflict = c.conflict(state.items, template.command, editingId === "new" ? undefined : editingId);
      if (conflict) throw new Error("O comando " + template.command + " conflita com " + conflict.command + ". Escolha um atalho que não seja o início de outro.");
      const result = await send({ type: "ST_SAVE", template, ...(editingId === "new" ? {} : { id: editingId, expectedRevision: revision }) });
      drafts.delete(editingId); active = result.item.id; drafts.set(active, newDraft(result.item));
      await refresh(); renderEditor(); renderList(); status("Template salvo. O comando já está disponível nas abas abertas do Opa!.");
    } catch (error) { status(error.message, true); }
    finally { busy = false; controls(); }
  });
  id("duplicate").addEventListener("click", () => {
    if (active !== "new" && drafts.get("new")?.dirty) { status("Há um novo template em edição. Salve ou limpe esse rascunho antes de duplicar outro.", true); return; }
    const value = read();
    // Duplicates need a new independent command; suffixing the original would conflict by prefix.
    const command = "";
    drafts.set("new", { ...value, name: (value.name.slice(0, 110) || "Mensagem") + " (cópia)", command, dirty: true }); active = "new";
    renderEditor(); renderList(); fields.name.focus();
  });
  id("delete").addEventListener("click", () => {
    const item = state.items.find((entry) => entry.id === active); if (!item) return;
    id("delete-question").textContent = "Excluir o template “" + item.name + "” (" + item.command + ")?"; id("delete-confirm").hidden = false;
  });
  id("delete-cancel").addEventListener("click", () => { id("delete-confirm").hidden = true; });
  id("delete-yes").addEventListener("click", async () => {
    if (busy || active === "new") return;
    const deletingId = active; const revision = current().revision;
    busy = true; controls();
    try {
      await send({ type: "ST_DELETE", id: deletingId, expectedRevision: revision });
      drafts.delete(deletingId); active = "new"; await refresh(); renderEditor(); status("Template excluído.");
    } catch (error) { status(error.message, true); }
    finally { busy = false; controls(); }
  });
  async function saveSettings() {
    id("enabled").disabled = id("trigger").disabled = true;
    try {
      const result = await send({ type: "ST_SETTINGS", settings: { enabled: id("enabled").checked, trigger: id("trigger").value } });
      state.settings = result.settings; status("Preferência de expansão salva.");
    } catch (error) { id("enabled").checked = state.settings.enabled; id("trigger").value = state.settings.trigger; status(error.message, true); }
    finally { id("enabled").disabled = id("trigger").disabled = false; }
  }
  id("enabled").addEventListener("change", () => void saveSettings()); id("trigger").addEventListener("change", () => void saveSettings());
  id("export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(c.backup(state.items), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "Opa-Speed-Utils-Mensagens.json";
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); status("Backup exportado com os templates salvos.");
  });
  id("import").addEventListener("click", () => id("file").click());
  id("file").addEventListener("change", async () => {
    const file = id("file").files[0]; id("file").value = ""; if (!file) return;
    try {
      if (file.size > 8000000) throw new Error("O arquivo selecionado é grande demais para importar de uma vez.");
      let backup; try { backup = JSON.parse(await file.text()); } catch { throw new Error("O arquivo não contém um backup JSON válido."); }
      c.imported(backup); const result = await send({ type: "ST_IMPORT", backup }); accept(result.state);
      status(result.added + " template(s) importado(s). " + result.skipped + " comando(s) iguais ou com prefixo em conflito ignorado(s), preservando os existentes.");
    } catch (error) { status(error.message, true); }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.keys(changes).some((key) => key === c.settingsKey || key.startsWith(c.prefix))) void refresh().catch((error) => status(error.message, true));
  });
  renderEditor(); void refresh().catch((error) => status(error.message, true));
})();
