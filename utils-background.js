"use strict";
function utilsSender(sender, allowOpa = false) {
  if (sender.id !== chrome.runtime.id) return false;
  if (sender.url?.startsWith(chrome.runtime.getURL(""))) return true;
  if (!allowOpa || !Number.isInteger(sender.tab?.id) || sender.frameId !== 0) return false;
  try { return new URL(sender.url).origin === core.opaOrigin; } catch { return false; }
}
async function todoState() {
  const stored = await chrome.storage.local.get(null);
  const tickets = Object.entries(stored).filter(([key, value]) => key.startsWith(OPA_TODO.ticketPrefix)
    && OPA_TODO.ticketIdPattern.test(key.slice(OPA_TODO.ticketPrefix.length)) && Array.isArray(value) && value.length)
    .map(([key, tasks]) => {
      const id = key.slice(OPA_TODO.ticketPrefix.length);
      return { id, protocol: OPA_TODO.ticketProtocol(stored[OPA_TODO.protocolPrefix + id], id), tasks };
    });
  return { enabled: stored[OPA_TODO.enabledKey] !== false, tickets,
    presets: stored[OPA_TODO.presetsKey] || OPA_TODO.defaultPresets };
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message?.type?.startsWith("SU_")) return false;
  if (!utilsSender(sender)) { reply({ ok: false, error: "Abra o menu ou as opções da extensão." }); return false; }
  const run = async () => {
    switch (message.type) {
      case "SU_TODO_STATE": return { ok: true, state: await todoState() };
      case "SU_SET_TODO": return serial(async () => {
        if (typeof message.enabled !== "boolean") throw new Error("Configuração inválida.");
        await chrome.storage.local.set({ [OPA_TODO.enabledKey]: message.enabled });
        return { ok: true, state: await todoState() };
      });
      default: throw new Error("Ação desconhecida.");
    }
  };
  run().then(reply, (error) => reply({ ok: false, error: error.message || "Não foi possível concluir a ação." }));
  return true;
});
