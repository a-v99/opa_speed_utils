"use strict";
(() => {
  const c = SpeedTemplates;
  const panel = document.getElementById("templates-summary");
  const list = document.getElementById("templates-quick-list");
  const preview = document.getElementById("templates-quick-preview");
  const status = document.getElementById("templates-quick-status");
  let items = []; let active; let epoch = 0;
  function renderList(resetScroll = false) {
    const scroll = resetScroll ? 0 : list.scrollTop;
    list.replaceChildren(); const visible = c.search(items, document.getElementById("templates-quick-search").value);
    for (const item of visible) {
      const button = document.createElement("button"); button.type = "button"; button.className = "template-quick-item";
      const name = document.createElement("span"); name.textContent = item.name;
      const command = document.createElement("code"); command.textContent = item.command;
      button.append(name, command); button.setAttribute("aria-pressed", String(active?.id === item.id));
      button.addEventListener("click", () => { active = item; renderList(); renderPreview(); }); list.append(button);
    }
    if (!visible.length) { const empty = document.createElement("p"); empty.textContent = items.length ? "Nenhum template encontrado." : "Cadastre seus primeiros comandos em Gerenciar mensagens."; list.append(empty); }
    list.scrollTop = scroll;
  }
  function renderPreview() { preview.textContent = active?.text || "Selecione um template para visualizar a mensagem."; document.getElementById("templates-quick-copy").disabled = !active; }
  async function render() {
    const current = ++epoch;
    try {
      const { state } = await SpeedVideosView.send({ type: "ST_STATE" }); if (epoch !== current) return;
      items = state.items; active = items.find((item) => item.id === active?.id);
      status.textContent = items.length + " template(s) · " + (state.settings.enabled ? "Atalhos ativos no Opa!" : "Atalhos desativados"); renderList(); renderPreview();
    } catch (error) { status.textContent = error.message; }
  }
  document.getElementById("tab-mensagens").addEventListener("click", () => void render());
  document.getElementById("templates-quick-search").addEventListener("input", () => renderList(true));
  document.getElementById("templates-quick-manage").addEventListener("click", () => { void SpeedVideosView.send({ type: "ST_OPEN" }); });
  document.getElementById("templates-quick-copy").addEventListener("click", async () => {
    if (!active) return;
    try { await navigator.clipboard.writeText(active.text); status.textContent = "Mensagem copiada."; }
    catch { status.textContent = "Não foi possível copiar. Selecione o texto da prévia ou tente novamente."; }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && !panel.hidden && Object.keys(changes).some((key) => key === c.settingsKey || key.startsWith(c.prefix))) void render();
  });
})();
