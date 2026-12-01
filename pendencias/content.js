(() => {
  if (globalThis.__opaSpeedUtilsTodo) return;
  let stopped = false;
  let observer;
  let storageChanged;
  let refreshFrame;
  const layout = globalThis.OpaLayout;
  const externalPending = globalThis.OpaExternalPending;
  const LIST = ".list .list_dados";
  const SIDEBAR = ".dialog_panel";
  const MODERN_CARDS = layout && `${layout.queue} ${layout.card}`;
  const CARDS = [LIST + " .chat", MODERN_CARDS].filter(Boolean).join(", ");
  const WATCHED = [".list_dados", SIDEBAR, layout?.queue, layout?.chat].filter(Boolean).join(", ");
  const COUNTER = "opa-todo-counter";
  const CARD_TASKS = "opa-todo-card-tasks";
  const tickets = new Map();
  const knownProtocols = new Set();
  const savingProtocols = new Set();
  let unsubscribeProtocols;
  let presets = OPA_TODO.defaultPresets;
  let active = null;
  let refreshScheduled = false;
  let enabled = true;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(className, text) {
    const node = element("button", className, text);
    node.type = "button";
    return node;
  }

  function tasksFor(ticketId) {
    return tickets.get(ticketId) ?? [];
  }

  function pendingLabel(count) {
    return count === 1 ? "1 pendência" : count + " pendências";
  }

  const panel = element("details");
  panel.id = "opa-todo-panel";

  const summary = element("summary", "opa-todo-heading");
  const icon = element("span", "opa-todo-icon", "✓");
  icon.setAttribute("aria-hidden", "true");
  summary.append(icon, element("span", null, "Pendências"));

  const body = element("div", "opa-todo-body");
  const status = element("p", "opa-todo-status");
  status.setAttribute("role", "status");
  const taskList = element("ul", "opa-todo-list");
  taskList.setAttribute("aria-label", "Tarefas deste atendimento");
  const empty = element("p", "opa-todo-empty", "Este atendimento ainda não tem tarefas.");

  const form = element("form", "opa-todo-form");
  const input = element("input", "opa-todo-input");
  input.type = "text";
  input.placeholder = "Escreva uma tarefa";
  input.setAttribute("aria-label", "Nova tarefa");
  input.autocomplete = "off";
  input.maxLength = OPA_TODO.maxTaskLength;
  input.required = true;
  const add = button("opa-todo-add", "Adicionar");
  add.type = "submit";
  form.append(input, add);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const label = input.value.trim();
    if (!label || !active || add.disabled) return;
    const ticketId = active.ticketId;
    add.disabled = true;
    const saved = await change("add", label);
    if (saved && active?.ticketId === ticketId && input.value.trim() === label) input.value = "";
    add.disabled = false;
  });

  const quick = element("div", "opa-todo-quick");
  const quickHeader = element("div", "opa-todo-quick-header");
  const managePresets = button("opa-todo-manage", "Gerenciar");
  managePresets.setAttribute("aria-label", "Gerenciar tags prontas");
  managePresets.setAttribute("aria-controls", "opa-todo-preset-form");
  managePresets.setAttribute("aria-expanded", "false");
  quickHeader.append(element("p", "opa-todo-quick-title", "Tags prontas"), managePresets);

  const presetForm = element("form", "opa-todo-form opa-todo-preset-form");
  presetForm.id = "opa-todo-preset-form";
  presetForm.hidden = true;
  const presetInput = element("input", "opa-todo-input");
  presetInput.type = "text";
  presetInput.placeholder = "Nome da tag";
  presetInput.setAttribute("aria-label", "Nova tag pronta");
  presetInput.autocomplete = "off";
  presetInput.maxLength = OPA_TODO.maxTaskLength;
  presetInput.required = true;
  const savePreset = button("opa-todo-add", "Salvar tag");
  savePreset.type = "submit";
  presetForm.append(presetInput, savePreset);
  presetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const label = presetInput.value.trim();
    if (!label || savePreset.disabled) return;
    savePreset.disabled = true;
    const saved = await change("preset-add", label);
    if (saved && presetInput.value.trim() === label) presetInput.value = "";
    savePreset.disabled = false;
  });

  const suggestions = element("div", "opa-todo-suggestions");
  const noPresets = element("p", "opa-todo-empty", "Nenhuma tag pronta cadastrada.");
  quick.append(quickHeader, presetForm, suggestions, noPresets);

  const notice = element("p", "opa-todo-error");
  notice.setAttribute("role", "alert");
  notice.hidden = true;
  body.append(status, taskList, empty, form, quick, notice);
  panel.append(summary, body);

  managePresets.addEventListener("click", () => {
    const editing = presetForm.hidden;
    setPresetEditor(editing);
    notice.hidden = true;
    renderPanel();
    if (editing) presetInput.focus({ preventScroll: true });
  });

  function setPresetEditor(editing) {
    presetForm.hidden = !editing;
    managePresets.setAttribute("aria-expanded", String(editing));
    managePresets.setAttribute("aria-label", editing ? "Concluir gerenciamento de tags" : "Gerenciar tags prontas");
    managePresets.textContent = editing ? "Concluir" : "Gerenciar";
    if (!editing) presetInput.value = "";
  }

  for (const type of ["keydown", "keyup", "click", "pointerdown", "pointerup"]) {
    panel.addEventListener(type, (event) => event.stopPropagation());
  }

  function currentSidebar() {
    const thread = layout && document.querySelector(layout.chat);
    if (thread) {
      const ticketId = thread.dataset.customerServiceId;
      const anchor = thread.querySelector(layout.tutorial("chat-panel-information"));
      return anchor && OPA_TODO.ticketIdPattern.test(ticketId) ? { ticketId, anchor, modern: true } : null;
    }
    for (const sidebar of document.querySelectorAll(SIDEBAR + "[data-id]")) {
      const ticketId = sidebar.getAttribute("data-id");
      const anchor = sidebar.querySelector(".observacao");
      const notesId = anchor?.getAttribute("data-atend-id");
      if (OPA_TODO.ticketIdPattern.test(ticketId) && anchor && (!notesId || notesId === ticketId)) {
        return { ticketId, anchor };
      }
    }
    return null;
  }

  async function change(action, value, taskId) {
    const current = active;
    const sidebar = currentSidebar();
    if (!current || sidebar?.ticketId !== current.ticketId || sidebar.anchor !== current.anchor) return false;
    notice.hidden = true;

    let errorMessage = "Não foi possível salvar. Tente novamente.";
    try {
      const response = await chrome.runtime.sendMessage({
        type: OPA_TODO.messageType,
        ticketId: current.ticketId,
        action,
        value,
        taskId,
      });
      if (response?.ok) return true;
      if (response?.error) errorMessage = response.error;
    } catch (error) {
      console.warn("Opa! Pendências", error);
    }

    if (active === current) {
      notice.textContent = errorMessage;
      notice.hidden = false;
      renderPanel();
    }
    return false;
  }

  function renderSuggestions(tasks) {
    const editing = !presetForm.hidden;
    suggestions.replaceChildren();
    noPresets.hidden = presets.length > 0;
    for (const { id, label } of presets) {
      if (editing) {
        const chip = element("span", "opa-todo-edit-chip");
        const remove = button("opa-todo-remove-preset", "×");
        remove.setAttribute("aria-label", "Remover tag pronta: " + label);
        remove.dataset.opaTodoFocus = "remove-preset:" + id;
        remove.addEventListener("click", () => void change("preset-remove", id));
        chip.append(element("span", null, label), remove);
        suggestions.append(chip);
        continue;
      }
      const exists = tasks.some((task) => task.id === "preset:" + id);
      const option = button("opa-todo-suggestion", (exists ? "✓ " : "+ ") + label);
      option.dataset.opaTodoFocus = "suggestion:" + id;
      option.setAttribute("aria-disabled", String(exists));
      option.addEventListener("click", () => {
        if (!exists) void change("preset", id);
      });
      suggestions.append(option);
    }
  }

  function renderPanel() {
    if (!active) return;
    const tasks = tasksFor(active.ticketId);
    const pending = tasks.filter((task) => !task.done).length;
    const completed = tasks.length - pending;
    const focusKey = document.activeElement?.dataset.opaTodoFocus;
    status.textContent = pendingLabel(pending) + " · " + completed + (completed === 1 ? " concluída" : " concluídas");

    renderSuggestions(tasks);
    taskList.replaceChildren();
    empty.hidden = tasks.length > 0;
    for (const task of tasks) {
      const row = element("li", "opa-todo-row");
      const label = element("label", "opa-todo-task");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = task.done;
      checkbox.dataset.opaTodoFocus = "task:" + task.id;
      checkbox.addEventListener("change", () => void change("complete", checkbox.checked, task.id));
      label.append(checkbox, element("span", null, task.label));

      const remove = button("opa-todo-remove", "×");
      remove.setAttribute("aria-label", "Remover tarefa: " + task.label);
      remove.dataset.opaTodoFocus = "remove:" + task.id;
      remove.addEventListener("click", () => void change("remove", undefined, task.id));
      row.append(label, remove);
      taskList.append(row);
    }

    if (focusKey) {
      const replacement = Array.from(panel.querySelectorAll("[data-opa-todo-focus]"))
        .find((node) => node.dataset.opaTodoFocus === focusKey);
      const fallback = focusKey.startsWith("remove-preset:") ? presetInput : input;
      (replacement ?? fallback).focus({ preventScroll: true });
    }
  }

  function refreshCards() {
    for (const card of document.querySelectorAll(CARDS)) {
      const modern = layout && card.matches(layout.card);
      const title = modern ? layout.cardBody(card)?.firstElementChild : card.querySelector(":scope > .corpo > .title");
      if (!title) continue;
      const ticketId = card.getAttribute(modern ? "itemid" : "data-id");
      const pending = enabled && ticketId && OPA_TODO.ticketIdPattern.test(ticketId)
        ? tasksFor(ticketId).filter((task) => !task.done)
        : [];
      const count = pending.length;
      let badge = title.querySelector(":scope > ." + COUNTER);
      let taskTags = title.parentElement.querySelector(":scope > ." + CARD_TASKS);
      if (count === 0) {
        badge?.remove();
        taskTags?.remove();
        continue;
      }
      if (!badge || badge.tagName !== "SPAN") {
        badge?.remove();
        badge = element("span", COUNTER);
        badge.setAttribute("role", "img");
        title.append(badge);
      }
      const text = String(count);
      if (badge.textContent !== text) {
        badge.textContent = text;
        badge.dataset.level = String(Math.min(count, 3));
        badge.title = pendingLabel(count);
        badge.setAttribute("aria-label", badge.title);
      }

      if (!taskTags) {
        taskTags = element("div", CARD_TASKS);
        taskTags.setAttribute("role", "list");
        taskTags.setAttribute("aria-label", "Tarefas pendentes");
      }
      const signature = JSON.stringify(pending.map((task) => task.label));
      if (taskTags.dataset.tasks !== signature) {
        const chips = pending.map((task) => {
          const chip = element("span", "opa-todo-card-task", task.label);
          chip.setAttribute("role", "listitem");
          return chip;
        });
        taskTags.replaceChildren(...chips);
        taskTags.dataset.tasks = signature;
      }
      const nativeTags = title.parentElement.querySelector(modern ? ":scope > .flex-wrap:has([data-truncatable-hook])" : ":scope > .tags");
      const anchor = nativeTags ?? title;
      if (anchor.nextElementSibling !== taskTags) anchor.after(taskTags);
    }
  }

  function refreshSidebar() {
    const next = enabled ? currentSidebar() : null;
    if (!next) {
      active = null;
      if (panel.isConnected) panel.remove();
      return;
    }

    const changedTicket = active?.ticketId !== next.ticketId;
    if (changedTicket) {
      panel.open = false;
      input.value = "";
      setPresetEditor(false);
      notice.hidden = true;
    }
    panel.classList.toggle("opa-todo-modern", next.modern === true);
    if (panel.nextElementSibling !== next.anchor) next.anchor.before(panel);
    if (changedTicket) {
      active = next;
      renderPanel();
    } else if (active.anchor !== next.anchor) {
      active = next;
    }
  }

  async function saveProtocols(entries) {
    for (const { id } of entries) savingProtocols.add(id);
    try {
      const response = await chrome.runtime.sendMessage({ type: OPA_TODO.messageType, action: "protocols", value: entries });
      if (!response?.ok) console.warn("Opa! Pendências", response?.error || "Não foi possível salvar os protocolos.");
    } catch (error) {
      console.warn("Opa! Pendências", error);
    } finally {
      for (const { id } of entries) savingProtocols.delete(id);
    }
  }

  function captureProtocols() {
    const missing = [...tickets].filter(([id, tasks]) => tasks.length && !knownProtocols.has(id) && !savingProtocols.has(id));
    if (!missing.length) return;
    const thread = layout && document.querySelector(layout.chat);
    const activeId = thread?.dataset.customerServiceId;
    const activeProtocol = layout?.protocol(thread);
    const entries = [];
    for (const [id] of missing) {
      const queueProtocol = externalPending?.protocol?.(id);
      const protocol = OPA_TODO.ticketProtocol(queueProtocol, id)
        || (id === activeId && OPA_TODO.ticketProtocol(activeProtocol, id));
      if (protocol) entries.push({ id, protocol });
    }
    for (let offset = 0; offset < entries.length; offset += OPA_TODO.maxProtocolBatch) {
      void saveProtocols(entries.slice(offset, offset + OPA_TODO.maxProtocolBatch));
    }
  }

  function scheduleRefresh() {
    if (stopped || refreshScheduled) return;
    refreshScheduled = true;
    refreshFrame = requestAnimationFrame(() => {
      refreshScheduled = false;
      refreshFrame = null;
      if (stopped) return;
      refreshCards();
      refreshSidebar();
      captureProtocols();
    });
  }

  function applyStorageValue(key, value) {
    if (key === OPA_TODO.enabledKey) {
      enabled = value !== false;
    } else if (key === OPA_TODO.presetsKey) {
      presets = Array.isArray(value) ? value : OPA_TODO.defaultPresets;
    } else if (key.startsWith(OPA_TODO.ticketPrefix)) {
      const id = key.slice(OPA_TODO.ticketPrefix.length);
      if (Array.isArray(value)) tickets.set(id, value);
      else tickets.delete(id);
    } else if (key.startsWith(OPA_TODO.protocolPrefix)) {
      const id = key.slice(OPA_TODO.protocolPrefix.length);
      if (OPA_TODO.ticketProtocol(value, id)) knownProtocols.add(id);
      else knownProtocols.delete(id);
    }
  }

  function applyStorageChanges(changes) {
    for (const [key, change] of Object.entries(changes)) applyStorageValue(key, change.newValue);
    scheduleRefresh();
    if (active && (
      Object.hasOwn(changes, OPA_TODO.presetsKey) ||
      Object.hasOwn(changes, OPA_TODO.ticketPrefix + active.ticketId)
    )) renderPanel();
  }

  async function start() {
    let buffered = [];
    storageChanged = (changes, area) => {
      if (area !== "local") return;
      if (buffered) buffered.push(changes);
      else applyStorageChanges(changes);
    };
    chrome.storage.onChanged.addListener(storageChanged);

    try {
      const saved = await chrome.storage.local.get(null);
      if (stopped) return;
      for (const [key, value] of Object.entries(saved)) applyStorageValue(key, value);
    } catch (error) {
      console.warn("Opa! Pendências", error);
      destroy();
      return;
    }
    const initialChanges = buffered;
    buffered = null;
    for (const changes of initialChanges) applyStorageChanges(changes);

    unsubscribeProtocols = externalPending?.onChange(captureProtocols);
    observer = new MutationObserver((records) => {
      const changed = records.some(({ target, addedNodes, removedNodes }) => {
        const node = target instanceof Element ? target : target.parentElement;
        if (!node || node.closest("#" + panel.id + ", ." + COUNTER + ", ." + CARD_TASKS)) return false;
        if (node.closest(WATCHED)) return true;
        return [...addedNodes, ...removedNodes].some((node) =>
          node instanceof Element && (node.matches(WATCHED) || node.querySelector(WATCHED))
        );
      });
      if (changed) scheduleRefresh();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-id", "data-atend-id", "itemid", "data-customer-service-id", "data-protocol"],
    });
    scheduleRefresh();
  }

  function destroy() {
    if (stopped) return;
    stopped = true;
    observer?.disconnect();
    unsubscribeProtocols?.();
    if (storageChanged) chrome.storage.onChanged.removeListener(storageChanged);
    if (refreshFrame != null) cancelAnimationFrame(refreshFrame);
    panel.remove();
    document.querySelectorAll("." + COUNTER + ", ." + CARD_TASKS).forEach((node) => node.remove());
    tickets.clear();
    if (globalThis.__opaSpeedUtilsTodo === instance) delete globalThis.__opaSpeedUtilsTodo;
  }
  const instance = { destroy };
  globalThis.__opaSpeedUtilsTodo = instance;
  void start();
})();
