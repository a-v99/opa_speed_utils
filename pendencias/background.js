chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== OPA_TODO.messageType) return;
  if (!utilsSender(sender, true)) {
    reply({ ok: false, error: "Abra a extensão ou um atendimento no Opa!." });
    return false;
  }

  // Serialize edits from different Opa tabs before reading the stored checklist.
  const write = serial(() => applyChange(message));
  write.then(
    (result) => reply(result ?? { ok: true }),
    (error) => {
      console.error("Opa! Speed Utils — Pendências", error);
      reply({ ok: false, error: error.message || "Não foi possível salvar a tarefa." });
    },
  );
  return true;
});

async function applyChange({ action, ticketId, value, taskId }) {
  if (action === "preset-add" || action === "preset-remove") return editPresets(action, value);
  if (action === "protocols") return rememberProtocols(value);

  if (typeof ticketId !== "string" || !OPA_TODO.ticketIdPattern.test(ticketId)) {
    throw new Error("ID de atendimento inválido");
  }

  const key = OPA_TODO.ticketPrefix + ticketId;
  let { [key]: tasks = [] } = await chrome.storage.local.get(key);
  tasks = OPA_TODO.validateTasks(tasks);

  switch (action) {
    case "preset": {
      const presets = await readPresets();
      const preset = presets.find((item) => item.id === value);
      if (!preset) return { ok: false, error: "Essa tag já foi removida." };
      const id = "preset:" + preset.id;
      if (tasks.some((task) => task.id === id)) return;
      if (tasks.length >= 500) throw new Error("Este atendimento já tem 500 tarefas.");
      tasks.push({ id, label: preset.label, done: false });
      break;
    }
    case "add": {
      const label = typeof value === "string" ? value.trim() : "";
      if (!label || label.length > OPA_TODO.maxTaskLength) throw new Error("Tarefa inválida");
      if (tasks.length >= 500) throw new Error("Este atendimento já tem 500 tarefas. Remova tarefas antigas para adicionar outra.");
      tasks.push({ id: crypto.randomUUID(), label, done: false });
      break;
    }
    case "complete": {
      const task = tasks.find((item) => item.id === taskId);
      if (!task || task.done === value) return;
      if (typeof value !== "boolean") throw new Error("Status inválido");
      task.done = value;
      break;
    }
    case "remove":
      tasks = tasks.filter((task) => task.id !== taskId);
      break;
    default:
      throw new Error("Ação inválida");
  }

  if (tasks.length) {
    await chrome.storage.local.set({ [key]: tasks });
  } else {
    await chrome.storage.local.remove([key, OPA_TODO.protocolPrefix + ticketId]);
  }
}

async function rememberProtocols(entries) {
  if (!Array.isArray(entries) || entries.length > OPA_TODO.maxProtocolBatch) throw new Error("Lista de protocolos inválida.");
  const protocols = new Map();
  for (const entry of entries) {
    const id = entry?.id;
    if (typeof id !== "string" || !OPA_TODO.ticketIdPattern.test(id)) continue;
    const protocol = OPA_TODO.ticketProtocol(entry.protocol, id);
    if (protocol) protocols.set(id, protocol);
  }
  if (!protocols.size) return;

  const keys = [...protocols.keys()].flatMap((id) => [OPA_TODO.ticketPrefix + id, OPA_TODO.protocolPrefix + id]);
  const stored = await chrome.storage.local.get(keys);
  const updates = {};
  for (const [id, protocol] of protocols) {
    const tasks = stored[OPA_TODO.ticketPrefix + id];
    const key = OPA_TODO.protocolPrefix + id;
    if (Array.isArray(tasks) && tasks.length && !OPA_TODO.ticketProtocol(stored[key], id)) updates[key] = protocol;
  }
  if (Object.keys(updates).length) await chrome.storage.local.set(updates);
}

async function readPresets() {
  const key = OPA_TODO.presetsKey;
  const { [key]: presets = OPA_TODO.defaultPresets } = await chrome.storage.local.get(key);
  return OPA_TODO.validatePresets(presets);
}

async function editPresets(action, value) {
  const presets = await readPresets();
  let updated;
  if (action === "preset-add") {
    const label = typeof value === "string" ? value.trim().normalize("NFC") : "";
    if (!label || label.length > OPA_TODO.maxTaskLength) throw new Error("Tag inválida");
    const normalized = label.toLowerCase();
    if (presets.length >= 200) throw new Error("Você já tem 200 tags prontas. Remova uma para adicionar outra.");
    if (presets.some((preset) => preset.label.toLowerCase() === normalized)) {
      return { ok: false, error: "Já existe uma tag com esse nome." };
    }
    updated = [...presets, { id: crypto.randomUUID(), label }];
  } else {
    updated = presets.filter((preset) => preset.id !== value);
    if (updated.length === presets.length) return;
  }
  await chrome.storage.local.set({ [OPA_TODO.presetsKey]: updated });
}
