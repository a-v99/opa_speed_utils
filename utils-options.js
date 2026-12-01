"use strict";
(() => {
  const ui = SpeedVideosView;
  const todoStatus = document.getElementById("todo-status");
  const on = document.getElementById("enable-todos");
  const off = document.getElementById("disable-todos");
  function status(node, message, error = false) { node.textContent = message; node.dataset.error = String(error); }
  async function renderTodos() {
    try {
      const { state } = await ui.send({ type: "SU_TODO_STATE" });
      const pending = state.tickets.reduce((total, ticket) => total + ticket.tasks.filter((task) => !task.done).length, 0);
      status(todoStatus, `${state.enabled ? "Ativo" : "Desativado"} no Opa! · ${pending} pendência(s) · ${state.presets.length} tag(s) pronta(s).`);
      on.disabled = state.enabled; off.disabled = !state.enabled;
    } catch (error) { status(todoStatus, error.message, true); }
  }
  for (const [button, enabled] of [[on, true], [off, false]]) button.addEventListener("click", async () => {
    on.disabled = off.disabled = true;
    try { await ui.send({ type: "SU_SET_TODO", enabled }); }
    catch (error) { status(todoStatus, error.message, true); }
    finally { await renderTodos(); }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.keys(changes).some((key) => key.startsWith("opa-todo/") || key === "opa-utils/todo-enabled")) void renderTodos();
  });
  void renderTodos();
})();
