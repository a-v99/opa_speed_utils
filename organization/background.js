"use strict";
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message?.type?.startsWith("OQ_")) return false;
  const fromOpaAllowed = ["OQ_ACTIVITY", "OQ_COLLAPSE", "OQ_OPEN"].includes(message.type);
  if (!utilsSender(sender, fromOpaAllowed)) { reply({ ok: false, error: "Abra o Opa! ou as opções da extensão." }); return false; }
  async function run() {
    const q = OpaQueue;
    switch (message.type) {
      case "OQ_STATE": {
        const saved = await chrome.storage.local.get([q.settingsKey, q.collapsedKey, q.expandedKey]);
        return { ok: true, settings: q.storedSettings(saved[q.settingsKey]), collapsed: saved[q.collapsedKey] || [], expanded: saved[q.expandedKey] || [] };
      }
      case "OQ_SAVE": return serial(async () => {
        if (!message.settings || typeof message.settings !== "object" || Array.isArray(message.settings)) throw new Error("Configuração da fila inválida.");
        const saved = await chrome.storage.local.get([q.settingsKey, OPA_TODO.presetsKey]);
        const previous = q.storedSettings(saved[q.settingsKey]);
        const settings = q.settings({ ...previous, ...message.settings }, true);
        const previousPriorities = new Set(previous.priorities.map(q.key));
        const addedPriorities = settings.priorities.filter((label) => !previousPriorities.has(q.key(label)));
        if (settings.filterMode === "only") {
          const included = new Set(settings.items.map(q.key));
          settings.items = q.list([...settings.items, ...addedPriorities.filter((label) => !included.has(q.key(label)))], true);
        }
        const presets = OPA_TODO.validatePresets(saved[OPA_TODO.presetsKey] ?? OPA_TODO.defaultPresets);
        const known = new Set(presets.map((preset) => q.key(preset.label)));
        const missing = settings.priorities.filter((label) => !known.has(q.key(label)));
        if (presets.length + missing.length > 200) throw new Error("As prioridades ultrapassariam o limite de 200 tags prontas. Remova uma tag ou uma prioridade antes de salvar.");
        const updated = [...presets, ...missing.map((label) => ({ id: crypto.randomUUID(), label }))];
        await chrome.storage.local.set({ [q.settingsKey]: settings, ...(missing.length ? { [OPA_TODO.presetsKey]: updated } : {}) });
        return { ok: true, settings, presets: updated, addedPresets: missing.length };
      });
      case "OQ_COLLAPSE": return serial(async () => {
        if (typeof message.id !== "string" || !message.id || message.id.length > 240 || typeof message.collapsed !== "boolean") throw new Error("Grupo inválido.");
        const saved = await chrome.storage.local.get([q.collapsedKey, q.expandedKey]);
        const values = new Set(Array.isArray(saved[q.collapsedKey]) ? saved[q.collapsedKey] : []);
        const expanded = new Set(Array.isArray(saved[q.expandedKey]) ? saved[q.expandedKey] : []);
        if (message.collapsed) { values.add(message.id); expanded.delete(message.id); }
        else { values.delete(message.id); expanded.add(message.id); }
        await chrome.storage.local.set({ [q.collapsedKey]: [...values].slice(-200), [q.expandedKey]: [...expanded].slice(-200) });
        return { ok: true };
      });
      case "OQ_ACTIVITY": return serial(async () => {
        if (!Array.isArray(message.records) || message.records.length > 200) throw new Error("Tempos inválidos.");
        const saved = await chrome.storage.local.get(q.activityKey);
        const activity = Object.assign(Object.create(null), saved[q.activityKey] || {});
        const now = Date.now();
        for (const record of message.records) {
          if (!record || typeof record.id !== "string" || !q.ticketPattern.test(record.id) || ["__proto__", "constructor", "prototype"].includes(record.id)
            || !Number.isFinite(record.lastMessageAt) || record.lastMessageAt <= 0 || record.lastMessageAt > now + 60000
            || !Number.isFinite(record.observedAt) || Math.abs(record.observedAt - now) > 600000
            || typeof record.unreadSignature !== "string" || record.unreadSignature.length > 100 || typeof record.uncertain !== "boolean") throw new Error("Tempo de atendimento inválido.");
          const previous = activity[record.id];
          if (previous?.observedAt > record.observedAt) continue;
          activity[record.id] = { lastMessageAt: Math.max(previous?.lastMessageAt || 0, record.lastMessageAt), observedAt: record.observedAt,
            unreadSignature: record.unreadSignature, uncertain: record.uncertain };
        }
        const entries = Object.entries(activity).filter(([, value]) => value && Number.isFinite(value.observedAt) && now - value.observedAt < 30 * 86400000)
          .sort((a, b) => b[1].observedAt - a[1].observedAt).slice(0, 1000);
        await chrome.storage.local.set({ [q.activityKey]: Object.fromEntries(entries) });
        return { ok: true };
      });
      case "OQ_OPEN":
        await chrome.tabs.create({ url: chrome.runtime.getURL("options.html") + "#fila" });
        return { ok: true };
      default: throw new Error("Ação da fila desconhecida.");
    }
  }
  run().then(reply, (error) => reply({ ok: false, error: error.message || "Não foi possível salvar a organização." }));
  return true;
});
