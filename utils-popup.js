"use strict";
(() => {
  const summary = document.getElementById("todo-summary");
  const list = document.getElementById("todo-summary-list");
  const count = document.getElementById("todo-summary-count");
  const error = document.getElementById("todo-summary-error");
  const completed = document.getElementById("show-completed");
  const todosTab = document.getElementById("tab-todos");
  const tools = Array.from(document.querySelectorAll(".utils-nav button[aria-controls]"), (tab) => ({
    tab,
    panel: document.getElementById(tab.getAttribute("aria-controls")),
  }));
  for (const selected of tools) {
    selected.tab.addEventListener("click", () => {
      for (const { tab, panel } of tools) {
        const active = tab === selected.tab;
        tab.setAttribute("aria-pressed", String(active));
        panel.hidden = !active;
      }
    });
  }
  let epoch = 0;
  async function render() {
    const current = ++epoch;
    try {
      const { state } = await SpeedVideosView.send({ type: "SU_TODO_STATE" });
      if (current !== epoch) return;
      const pending = state.tickets.reduce((total, ticket) => total + ticket.tasks.filter((task) => !task.done).length, 0);
      const ticketsWithPending = state.tickets.filter((ticket) => ticket.tasks.some((task) => !task.done)).length;
      count.textContent = `${pending} pendência${pending === 1 ? "" : "s"} em ${ticketsWithPending} atendimento${ticketsWithPending === 1 ? "" : "s"}`
        + (state.enabled ? "" : " · Exibição no Opa! desativada");
      list.replaceChildren();
      for (const ticket of state.tickets) {
        const tasks = ticket.tasks.filter((task) => completed.checked || !task.done);
        if (!tasks.length) continue;
        const card = document.createElement("article"); card.className = "todo-summary-card";
        const heading = document.createElement("h3");
        heading.textContent = ticket.protocol ? "Atendimento " + ticket.protocol : "Protocolo ainda não identificado";
        card.append(heading);
        for (const task of tasks) {
          const label = document.createElement("label"); label.className = "todo-summary-task";
          const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = task.done;
          const text = document.createElement("span"); text.textContent = task.label;
          checkbox.addEventListener("change", async () => {
            checkbox.disabled = true; error.hidden = true;
            try {
              await SpeedVideosView.send({ type: "opa-todo/change", action: "complete", ticketId: ticket.id, taskId: task.id, value: checkbox.checked });
            } catch (reason) { error.textContent = reason.message; error.hidden = false; }
            finally { await render(); }
          });
          label.append(checkbox, text); card.append(label);
        }
        list.append(card);
      }
      if (!list.childElementCount) {
        const empty = document.createElement("p"); empty.className = "todo-summary-empty";
        empty.textContent = completed.checked ? "Nenhuma tarefa cadastrada. Adicione tarefas na lateral de um atendimento." : "Nenhuma pendência em aberto. Adicione tarefas na lateral de um atendimento.";
        list.append(empty);
      }
    } catch (reason) { if (current === epoch) { error.textContent = reason.message; error.hidden = false; } }
  }
  todosTab.addEventListener("click", () => void render());
  completed.addEventListener("change", () => void render());
  document.getElementById("utils-options").addEventListener("click", () => void SpeedVideosView.send({ type: "SV_OPTIONS" }));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && !summary.hidden && Object.keys(changes).some((key) => key.startsWith("opa-todo/") || key === "opa-utils/todo-enabled")) void render();
  });
})();
