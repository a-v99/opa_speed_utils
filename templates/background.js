"use strict";
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message?.type?.startsWith("ST_")) return false;
  if (!utilsSender(sender)) { reply({ ok: false, error: "Abra o menu ou as opções da extensão para gerenciar os templates." }); return false; }
  const c = SpeedTemplates;
  async function state() {
    const saved = await chrome.storage.local.get(null);
    return { items: c.records(saved), settings: c.settings(saved[c.settingsKey]) };
  }
  function current(items) {
    if (typeof message.id !== "string" || !c.idPattern.test(message.id)) throw new Error("Template inválido.");
    const item = items.find((entry) => entry.id === message.id);
    if (!item) throw new Error("Este template foi removido. Selecione outro ou crie um novo.");
    if (message.expectedRevision !== item.revision) throw new Error("Este template mudou em outra aba. Use Recarregar salvo antes de gravar novamente.");
    return item;
  }
  async function run() {
    switch (message.type) {
      case "ST_STATE": return { ok: true, state: await state() };
      case "ST_SETTINGS": return serial(async () => {
        if (!message.settings || typeof message.settings !== "object" || Array.isArray(message.settings)) throw new Error("Configuração inválida.");
        const previous = await state();
        const settings = c.settings({ ...previous.settings, ...message.settings });
        await chrome.storage.local.set({ [c.settingsKey]: settings });
        return { ok: true, settings };
      });
      case "ST_SAVE": return serial(async () => {
        const previous = await state();
        const fields = c.input(message.template);
        const old = message.id === undefined || message.id === null ? null : current(previous.items);
        const conflict = c.conflict(previous.items, fields.command, old?.id);
        if (conflict) throw new Error("O comando " + fields.command + " conflita com " + conflict.command + ". Não é permitido que um comando seja igual ou seja o início de outro.");
        const now = Date.now();
        const item = { id: old?.id || crypto.randomUUID(), ...fields, revision: (old?.revision || 0) + 1, createdAt: old?.createdAt || now, updatedAt: now };
        await chrome.storage.local.set({ [c.prefix + item.id]: item });
        return { ok: true, item };
      });
      case "ST_DELETE": return serial(async () => {
        const previous = await state(); const item = current(previous.items);
        await chrome.storage.local.remove(c.prefix + item.id);
        return { ok: true };
      });
      case "ST_IMPORT": return serial(async () => {
        const imported = c.imported(message.backup); const previous = await state();
        const used = new Set(previous.items.map((item) => item.command));
        const changes = {}; const now = Date.now(); let added = 0; let skipped = 0;
        for (const fields of imported) {
          if ([...used].some((command) => c.commandsConflict(command, fields.command))) { skipped++; continue; }
          used.add(fields.command); const id = crypto.randomUUID();
          changes[c.prefix + id] = { id, ...fields, revision: 1, createdAt: now, updatedAt: now }; added++;
        }
        if (added) await chrome.storage.local.set(changes);
        return { ok: true, added, skipped, state: await state() };
      });
      case "ST_OPEN":
        await chrome.tabs.create({ url: chrome.runtime.getURL("options.html") + "#mensagens" });
        return { ok: true };
      default: throw new Error("Ação de templates desconhecida.");
    }
  }
  run().then(reply, (error) => reply({ ok: false, error: /quota|QUOTA_BYTES|MAX_WRITE/i.test(error.message || "")
    ? "Não foi possível salvar: o armazenamento local está cheio. Exporte seus templates e remova itens que não utiliza." : error.message || "Não foi possível concluir a ação." }));
  return true;
});
