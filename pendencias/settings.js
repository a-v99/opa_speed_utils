const OPA_TODO = {
  ticketPrefix: "opa-todo/ticket/",
  protocolPrefix: "opa-todo/protocol/",
  presetsKey: "opa-todo/presets",
  enabledKey: "opa-utils/todo-enabled",
  messageType: "opa-todo/change",
  maxTaskLength: 160,
  maxProtocolBatch: 200,
  ticketIdPattern: /^[a-z\d_-]{1,128}$/i,
  ticketProtocol(value, ticketId) {
    const protocol = typeof value === "string" ? value.trim() : "";
    return protocol.length <= 128 && protocol.toLowerCase() !== ticketId.toLowerCase() ? protocol : "";
  },
  validateTasks: (value) => validateTodoList(value, true),
  validatePresets: (value) => validateTodoList(value, false),
  defaultPresets: [
    { id: "extra-setor", label: "Abrir extra setor" },
    { id: "escalonar", label: "Escalonar" },
    { id: "cartao", label: "Abrir cartão" },
    { id: "base-de-testes", label: "Validar em base de testes" },
  ],
};

function validateTodoList(value, taskList) {
  if (!Array.isArray(value) || value.length > (taskList ? 500 : 200)) throw new Error("Lista de tarefas ou tags inválida.");
  const ids = new Set();
  return value.map((item) => {
    if (!item || typeof item.id !== "string" || !/^[a-z\d_:-]{1,160}$/i.test(item.id) || ids.has(item.id)
      || typeof item.label !== "string" || !item.label.trim() || item.label.length > OPA_TODO.maxTaskLength
      || (taskList && typeof item.done !== "boolean")) throw new Error("Tarefa ou tag inválida.");
    ids.add(item.id);
    return { id: item.id, label: item.label.trim().normalize("NFC"), ...(taskList ? { done: item.done } : {}) };
  });
}
