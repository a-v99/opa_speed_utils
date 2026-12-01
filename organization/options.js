"use strict";
(() => {
  const form = document.getElementById("queue-form");
  const status = document.getElementById("queue-status");
  const priorityList = document.getElementById("queue-priority-list");
  const priorityInput = document.getElementById("queue-priority-input");
  let priorities = [];
  let dragged = null;
  let busy = false;
  const bools = ["grouping", "byCount", "subgroups", "keepPinned", "sort", "unreadFirst", "inactiveFirst", "alerts", "showUnmapped"];
  const selects = ["source", "filterMode", "countOrder"];
  const control = (name) => document.getElementById("queue-" + name);
  const lines = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  function message(value, error = false) { status.textContent = value; status.dataset.error = String(error); }
  function move(index, destination) {
    if (destination < 0 || destination >= priorities.length || index === destination) return;
    const [item] = priorities.splice(index, 1); priorities.splice(destination, 0, item); renderPriorities();
  }
  function renderPriorities() {
    priorityList.replaceChildren();
    priorities.forEach((label, index) => {
      const row = document.createElement("li"); row.draggable = true; row.className = "queue-priority-row";
      const text = document.createElement("span"); text.textContent = (index + 1) + ". " + label; row.append(text);
      for (const [symbol, title, action, disabled] of [
        ["↑", "Subir prioridade de " + label, () => move(index, index - 1), index === 0],
        ["↓", "Descer prioridade de " + label, () => move(index, index + 1), index === priorities.length - 1],
        ["×", "Remover prioridade de " + label, () => { priorities.splice(index, 1); renderPriorities(); }, false],
      ]) {
        const button = document.createElement("button"); button.type = "button"; button.className = "secondary";
        button.textContent = symbol; button.setAttribute("aria-label", title); button.disabled = disabled;
        button.addEventListener("click", action); row.append(button);
      }
      row.addEventListener("dragstart", (event) => { dragged = index; event.dataTransfer?.setData("text/plain", String(index)); });
      row.addEventListener("dragover", (event) => event.preventDefault());
      row.addEventListener("drop", (event) => { event.preventDefault(); if (dragged !== null) move(dragged, index); dragged = null; });
      row.addEventListener("dragend", () => { dragged = null; });
      priorityList.append(row);
    });
  }
  function render(settings) {
    for (const name of bools) control(name).checked = settings[name];
    for (const name of selects) control(name).value = settings[name];
    control("inactivityHours").value = Math.floor(settings.inactivityMinutes / 60);
    control("inactivityMinutes").value = settings.inactivityMinutes % 60;
    control("items").value = settings.items.join("\n");
    control("ignoredAlerts").value = settings.ignoredAlerts.join("\n");
    settings.labels.forEach((label, index) => { control("label-" + index).value = label; });
    priorities = [...settings.priorities]; renderPriorities();
  }
  function read() {
    const value = {};
    for (const name of bools) value[name] = control(name).checked;
    for (const name of selects) value[name] = control(name).value;
    const hours = Number(control("inactivityHours").value);
    const minutes = Number(control("inactivityMinutes").value);
    if (!control("inactivityHours").value.trim() || !control("inactivityMinutes").value.trim()
      || !Number.isInteger(hours) || hours < 0 || hours > 168 || !Number.isInteger(minutes) || minutes < 0 || minutes > 59) {
      throw new Error("Informe horas de 0 a 168 e minutos de 0 a 59.");
    }
    return OpaQueue.settings({ ...value, inactivityMinutes: hours * 60 + minutes,
      items: lines(control("items").value), ignoredAlerts: lines(control("ignoredAlerts").value), priorities,
      labels: [0, 1, 2, 3].map((index) => control("label-" + index).value) }, true);
  }
  document.getElementById("queue-add-priority").addEventListener("click", () => {
    const label = priorityInput.value.trim();
    if (!label) return;
    if (priorities.some((item) => OpaQueue.key(item) === OpaQueue.key(label))) { message("Este item já está na prioridade.", true); return; }
    try {
      const next = OpaQueue.list([...priorities, label], true);
      let items = null;
      if (control("filterMode").value === "only") {
        items = OpaQueue.list(lines(control("items").value), true);
        if (!items.some((item) => OpaQueue.key(item) === OpaQueue.key(label))) items = OpaQueue.list([...items, label], true);
      }
      priorities = next;
      if (items) control("items").value = items.join("\n");
      renderPriorities(); priorityInput.value = "";
      message("Prioridade adicionada. Salve a organização para disponibilizar a tag pronta em Pendências e aplicar à fila.");
    }
    catch (error) { message(error.message, true); }
  });
  priorityInput.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); document.getElementById("queue-add-priority").click(); } });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true; document.getElementById("queue-save").disabled = true;
    try {
      const result = await SpeedVideosView.send({ type: "OQ_SAVE", settings: read() });
      render(result.settings);
      if (result.presets) renderSuggestions(result.presets);
      message("Organização salva. Os itens de prioridade estão disponíveis nas tags prontas de Pendências. As abas abertas do Opa! recebem as alterações automaticamente.");
    } catch (error) { message(error.message, true); }
    finally { busy = false; document.getElementById("queue-save").disabled = false; }
  });
  document.getElementById("queue-reset").addEventListener("click", () => { render(OpaQueue.settings()); message("Padrões preenchidos. Clique em Salvar organização para aplicar."); });
  function renderSuggestions(presets) {
    const suggestions = document.getElementById("queue-known-items"); suggestions.replaceChildren();
    for (const label of OpaQueue.list([...presets.map((preset) => preset.label), "Aguardando cartão"].slice(0, 200))) {
      const option = document.createElement("option"); option.value = label; suggestions.append(option);
    }
  }
  async function start() {
    try {
      const result = await SpeedVideosView.send({ type: "OQ_STATE" }); render(result.settings);
      const { state } = await SpeedVideosView.send({ type: "SU_TODO_STATE" });
      renderSuggestions(state.presets);
      message("Escolha os grupos, filtros e prioridades da sua fila.");
    } catch (error) { message(error.message, true); }
  }
  void start();
})();
