"use strict";
(() => {
  if (globalThis.__opaSpeedQueue || location.hostname !== "suporte.ixcsoft.com.br") return;
  const q = OpaQueue;
  const layout = globalThis.OpaLayout;
  const externalPending = globalThis.OpaExternalPending;
  const modernList = layout && `${layout.queue} [data-sidebar="content"] ul[data-sidebar="menu"]`;
  const modernUnread = '[data-unread-count]:not([data-unread-count="0"], [data-unread-count=""]), [data-unread="true"]';
  const modernUnreadDot = "span.rounded-full.overflow-hidden > span.rounded-full > span.rounded-full.bg-orange-600, "
    + "span.rounded-full.bg-orange-600.h-4.w-4:empty";
  const owned = "[data-opa-queue-ui]";
  const records = new Map();
  const headers = new Map();
  const tickets = new Map();
  let config = q.settings();
  let activity = Object.create(null);
  let collapsed = new Set();
  let expanded = new Set();
  let presetLabels = [...q.defaultPresetLabels];
  let scopeIntent = null;
  let departmentWasSelected = false;
  let conflictReported = false;
  let list = null;
  let modern = false;
  let virtualViewport = null;
  let unsupportedViewport = null;
  let observer;
  let timer;
  let frame;
  let stopped = false;
  let ready = false;
  let queued = false;
  let buffered = [];
  let lastMessageView = null;
  let pendingActivity = new Map();
  let activityTimer;
  const callbacks = [];
  const clickTimers = new Set();

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }
  function text(element, value) { if (element.textContent !== value) element.textContent = value; }
  async function send(message) {
    if (stopped) return;
    try {
      const result = await chrome.runtime.sendMessage(message);
      if (!result?.ok) throw new Error(result?.error || "Não foi possível atualizar a fila.");
      return result;
    } catch (error) {
      if (/Extension context invalidated/i.test(error.message || "")) destroy();
      else console.warn("Opa! Speed Utils — Fila", error.message);
    }
  }
  function original(container) {
    let record = records.get(container);
    if (!record) {
      record = { order: container.style.getPropertyValue("order"), orderPriority: container.style.getPropertyPriority("order"),
        display: container.style.getPropertyValue("display"), displayPriority: container.style.getPropertyPriority("display") };
      records.set(container, record);
    } else {
      if (record.lastOrder === undefined || container.style.order !== record.lastOrder) {
        record.order = container.style.getPropertyValue("order"); record.orderPriority = container.style.getPropertyPriority("order");
      }
      if (record.lastDisplay === undefined || container.style.display !== record.lastDisplay) {
        record.display = container.style.getPropertyValue("display"); record.displayPriority = container.style.getPropertyPriority("display");
      }
    }
    return record;
  }
  function restoreProperty(container, name, value, priority) {
    if (value) container.style.setProperty(name, value, priority);
    else container.style.removeProperty(name);
  }
  function restorePosition(container, record) {
    if (record.lastOrder !== undefined && container.style.order === record.lastOrder) restoreProperty(container, "order", record.order, record.orderPriority);
    if (record.lastDisplay !== undefined && container.style.display === record.lastDisplay) restoreProperty(container, "display", record.display, record.displayPriority);
    delete record.lastOrder; delete record.lastDisplay;
    container.classList.remove("opa-queue-row-hidden");
  }
  function restoreContainer(container, record) {
    restorePosition(container, record);
    container.querySelectorAll(".opa-queue-alert, .opa-queue-pending-status").forEach((element) => element.remove());
    const cardSelector = modern ? layout.card : ".chat";
    const chat = container.matches(cardSelector) ? container : container.querySelector(cardSelector);
    chat?.classList.remove("opa-queue-inactive", "opa-queue-unmapped");
  }
  function cleanList() {
    for (const [container, record] of records) restoreContainer(container, record);
    records.clear();
    headers.forEach((header) => header.remove()); headers.clear();
    list?.classList.remove("opa-queue-managed", "opa-queue-modern");
    preserveVirtualRange();
    restoreVirtualViewport();
    unsupportedViewport = null;
    lastMessageView = null;
  }
  function applyPosition(entry, order, hidden) {
    const record = original(entry.container);
    const targetOrder = String(order);
    if (entry.container.style.order !== targetOrder) entry.container.style.setProperty("order", targetOrder);
    record.lastOrder = targetOrder;
    if (modern) {
      // Keep the wrapper measurable by Opa's virtualizer even when its group is collapsed.
      entry.container.classList.toggle("opa-queue-row-hidden", hidden);
      return;
    }
    const targetDisplay = hidden ? "none" : record.display;
    if (entry.container.style.display !== targetDisplay) restoreProperty(entry.container, "display", targetDisplay, record.displayPriority);
    record.lastDisplay = targetDisplay;
  }
  function scopeKind(element) {
    if (!(element instanceof Element)) return null;
    const name = q.key(element.getAttribute("data-id") || "").replace(/[_-]/g, " ");
    const label = q.key(element.textContent);
    const mine = ["meus atendimentos", "my customer services", "my customer service", "my services", "my tickets", "mis atenciones", "mis atendimientos", "mis servicios"];
    const departments = ["meus departamentos", "my departments", "mis departamentos"];
    if (mine.includes(name) || mine.includes(label)) return "mine";
    if (departments.includes(name) || departments.includes(label)) return "departments";
    return null;
  }
  function scopeControl(kind) {
    const selector = kind === "mine" ? '[data-id="meus_atendimentos"]' : '[data-id="meus_departamentos"]';
    return document.querySelector(selector) || [...document.querySelectorAll('button, [role="button"], [data-id]')].find((element) => scopeKind(element) === kind);
  }
  function selectedControl(element) {
    if (!element) return false;
    for (const name of ["aria-pressed", "aria-selected"]) {
      const value = element.getAttribute(name);
      if (value === "true" || value === "false") return value === "true";
    }
    return element.classList.contains("selected_filtro_user_status");
  }
  function inMyQueue() {
    if (modern) {
      const selector = layout.tutorial("customer-service-view-selector");
      return scopeKind(list.closest(layout.queue)?.querySelector(selector)) === "mine";
    }
    if (scopeIntent && !scopeIntent.control.isConnected) scopeIntent = null;
    const mine = scopeControl("mine");
    const departments = scopeControl("departments");
    if (selectedControl(departments)) { departmentWasSelected = true; return false; }
    if (!selectedControl(mine)) return false;
    if (scopeIntent?.kind === "departments") {
      if (!departmentWasSelected) return false;
      scopeIntent = null;
    }
    return true;
  }
  function unreadSignature(chat, row) {
    const badge = modern
      ? row.querySelector(modernUnread) || (row.matches(modernUnread) ? row : null)
      : chat.querySelector(".notifica.piscar");
    if (badge) {
      const count = badge.getAttribute("data-unread-count") || (badge === chat || badge === row ? "" : badge.textContent.trim());
      return "unread:" + count.slice(0, 80);
    }
    const dot = modern ? row.querySelector(modernUnreadDot) : null;
    if (!dot) return "read";
    const count = dot.nextElementSibling?.textContent.trim() || "";
    return "unread:" + (/^\d+\+?$/.test(count) ? count.slice(0, 80) : "");
  }
  function readCards() {
    const entries = [];
    const selector = modern ? layout.card : ".chat";
    for (const child of list.children) {
      if (child.matches(owned)) continue;
      const chat = child.matches(selector) ? child : child.querySelector(selector);
      const id = chat?.getAttribute(modern ? "itemid" : "data-id");
      if (!chat || !id || !q.ticketPattern.test(id)) continue;
      const record = original(child);
      // An element hidden by Opa itself belongs to its current filter, not ours.
      if (record.display === "none" || child.hidden || chat.hidden || chat.style.display === "none"
        || child.getAttribute("aria-hidden") === "true" || chat.getAttribute("aria-hidden") === "true"
        || getComputedStyle(chat).display === "none"
        || (record.lastDisplay !== "none" && getComputedStyle(child).display === "none")) continue;
      const tags = modern ? q.list((chat.dataset.tagNames || "").split("|").slice(0, 200))
        : [...chat.querySelectorAll('.tags .tag:not([data-opalert-tag]):not([id^="tag-departamento-"])')]
          .map((element) => element.textContent.trim()).filter(Boolean);
      const signature = unreadSignature(chat, child);
      const rawOrder = modern ? child.dataset.index : record.order;
      const pinned = modern ? chat.matches('[data-pinned="true"]') || Boolean(chat.querySelector('.fa-thumbtack, [aria-label="Fixado"]'))
        : Boolean(chat.querySelector(".icone-atendimento-fixado"));
      entries.push({ id, chat, container: child, tasks: tickets.get(id) || [], tags,
        pinned, unread: signature !== "read", signature, order: rawOrder && Number.isFinite(Number(rawOrder)) ? Number(rawOrder) : entries.length });
    }
    return entries;
  }
  function virtualOffset(row) {
    return Number(row.style.transform.match(/^translateY\((-?[\d.]+)px\)$/)?.[1]);
  }
  function hasPartialVirtualRange(rows, virtualHeight) {
    if (!rows.length) return false;
    if (!rows.every((row, index) => row.dataset.index === String(index))) return true;
    const last = rows.at(-1);
    const offset = virtualOffset(last);
    const lastHeight = last.getBoundingClientRect().height;
    return !(lastHeight > 0 && virtualHeight > 0 && virtualHeight <= offset + lastHeight + 24);
  }
  function preserveVirtualRange(firstRow) {
    if (!list) return;
    const style = list.style;
    // Keep the original scroll space and the starting position of the mounted rows.
    const height = firstRow ? style.height : "";
    const offset = firstRow ? Math.max(0, virtualOffset(firstRow) || 0) + "px" : "";
    for (const [name, value] of [["--opa-queue-reserved-height", height], ["--opa-queue-range-start", offset]]) {
      if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
    }
  }
  function resizeVirtualContent() {
    if (!virtualViewport) return;
    const height = Math.ceil(list.getBoundingClientRect().height) + "px";
    const style = virtualViewport.content.style;
    if (style.getPropertyValue("--opa-queue-content-height") !== height) style.setProperty("--opa-queue-content-height", height);
  }
  function expandVirtualViewport(virtualHeight, partial) {
    if (unsupportedViewport === list) return;
    const native = list.parentElement;
    const content = native?.parentElement;
    const scroll = content?.parentElement;
    if (virtualViewport && (virtualViewport.native !== native || virtualViewport.content !== content
      || virtualViewport.scroll !== scroll)) restoreVirtualViewport();
    if (!native?.matches(".sidebar-scroll") || !content?.matches('[data-sidebar="group-content"]')
      || !scroll?.matches('[data-sidebar="group"]')) return;
    const height = Math.ceil(virtualHeight) + "px";
    const style = native.style;
    if (style.getPropertyValue("--opa-queue-native-height") !== height) style.setProperty("--opa-queue-native-height", height);

    if (!virtualViewport) {
      const offset = native.scrollTop;
      native.scrollTop = 0;
      // Keep Opa's measured viewport tall and scroll its existing outer group.
      const sizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(resizeVirtualContent) : null;
      virtualViewport = { native, content, scroll, sizeObserver, loading: null };
      content.style.setProperty("--opa-queue-content-height", height);
      native.classList.add("opa-queue-virtual-native");
      content.classList.add("opa-queue-virtual-content");
      scroll.classList.add("opa-queue-virtual-scroll");
      scroll.scrollTop = offset;
      sizeObserver?.observe(list);
    }
    if (!partial) {
      clearTimeout(virtualViewport.loading); virtualViewport.loading = null;
    } else if (virtualViewport.loading === null) {
      virtualViewport.loading = setTimeout(() => {
        // Restore native scrolling if Opa does not respond to the viewport resize.
        unsupportedViewport = list;
        restoreVirtualViewport();
        schedule();
      }, 1200);
    }
  }
  function restoreVirtualViewport() {
    if (!virtualViewport) return;
    const { native, content, scroll, sizeObserver, loading } = virtualViewport;
    const offset = scroll.scrollTop;
    virtualViewport = null;
    clearTimeout(loading);
    sizeObserver?.disconnect();
    native.classList.remove("opa-queue-virtual-native");
    native.style.removeProperty("--opa-queue-native-height");
    content.classList.remove("opa-queue-virtual-content");
    content.style.removeProperty("--opa-queue-content-height");
    scroll.classList.remove("opa-queue-virtual-scroll");
    native.scrollTop = offset;
  }
  function saveActivity(id, record) {
    activity[id] = record;
    pendingActivity.set(id, { id, ...record });
    if (!activityTimer) activityTimer = setTimeout(flushActivity, 300);
  }
  function flushActivity() {
    clearTimeout(activityTimer); activityTimer = null;
    const changed = [...pendingActivity.values()]; pendingActivity.clear();
    for (let offset = 0; offset < changed.length; offset += 200) void send({ type: "OQ_ACTIVITY", records: changed.slice(offset, offset + 200) });
  }
  function activeConversation(entries) {
    if (modern) {
      const thread = document.querySelector(layout.chat);
      return {
        active: entries.find((entry) => entry.id === thread?.dataset.customerServiceId),
        messages: thread?.querySelectorAll(`${layout.messages} [data-message-id][data-message-date]`) ?? [],
        dateAttribute: "data-message-date",
      };
    }
    const sidebar = document.querySelector(".dialog_panel[data-id]");
    const sidebarId = sidebar?.getAttribute("data-id");
    const protocol = document.querySelector(".protocolo")?.textContent.replace(/^\s*Protocolo:\s*/i, "").trim();
    const byProtocol = protocol ? entries.find((entry) => [...entry.chat.querySelectorAll('.corpo > div[style*="font-size: 0px"]')]
      .some((element) => element.textContent.trim() === protocol)) : null;
    const byId = entries.find((entry) => entry.id === sidebarId);
    const noteId = sidebar?.querySelector(".observacao[data-atend-id]")?.getAttribute("data-atend-id");
    const consistent = (!sidebarId || !noteId || noteId === sidebarId) && (!byProtocol || !sidebarId || byProtocol.id === sidebarId);
    return {
      active: consistent && (!protocol || byProtocol) ? byProtocol || byId : null,
      messages: document.querySelectorAll(".dialog_dados .corpo [data-time]"),
      dateAttribute: "data-time",
    };
  }
  function captureActivity(entries) {
    const { active, messages, dateAttribute } = activeConversation(entries);
    if (active) {
      let latest = 0;
      for (const element of messages) {
        const time = q.parseTime(element.getAttribute(dateAttribute));
        if (time && time <= Date.now() + 60000) latest = Math.max(latest, time);
      }
      const previous = activity[active.id];
      const oldMessages = lastMessageView && lastMessageView.id !== active.id && lastMessageView.first === messages[0] && lastMessageView.latest === latest;
      if (!oldMessages) lastMessageView = { id: active.id, first: messages[0], latest };
      if (!oldMessages && latest && (!previous || latest > previous.lastMessageAt || (!previous.uncertain && !active.unread && previous.unreadSignature !== active.signature))) {
        saveActivity(active.id, { lastMessageAt: Math.max(latest, previous?.lastMessageAt || 0), observedAt: Date.now(), unreadSignature: active.signature, uncertain: false });
      }
    }
    for (const entry of entries) {
      const previous = activity[entry.id];
      if (previous && entry.unread && previous.unreadSignature !== entry.signature && !previous.uncertain) {
        // A new badge is evidence of a newer message, not its exact timestamp.
        saveActivity(entry.id, { ...previous, observedAt: Date.now(), unreadSignature: entry.signature, uncertain: true });
      }
    }
  }
  function updateAlert(entry) {
    const { chat, status } = entry;
    chat.classList.toggle("opa-queue-inactive", status.kind === "inactive");
    chat.classList.toggle("opa-queue-unmapped", status.kind === "unmapped");
    let badge = chat.querySelector(".opa-queue-alert");
    if (status.kind === "none") { badge?.remove(); return; }
    const body = modern ? layout.cardBody(chat) : chat.querySelector(":scope > .corpo");
    if (!body) return;
    if (!badge) { badge = node("div", "opa-queue-alert"); badge.dataset.opaQueueUi = "alert"; body.append(badge); }
    text(badge, status.kind === "inactive" ? "Sem interação há " + q.duration(status.minutes) : "Abra para mapear o tempo");
    badge.title = status.kind === "inactive" ? "Tempo desde a última mensagem carregada neste atendimento." : "O horário ainda não foi mapeado ou há mensagem nova. Abra o atendimento para atualizar.";
    badge.dataset.kind = status.kind;
  }
  function updatePendingStatus(entry) {
    const { chat, id } = entry;
    const labels = Object.entries(q.pendingStatusLabels)
      .filter(([kind]) => externalPending?.status(id, kind) === true)
      .map(([, label]) => label);
    let badge = chat.querySelector(".opa-queue-pending-status");
    if (!labels.length) { badge?.remove(); return; }
    const body = layout.cardBody(chat);
    if (!body) return;
    if (!badge || badge.tagName !== "SPAN") {
      badge?.remove();
      badge = node("span", "opa-queue-pending-status");
      badge.dataset.opaQueueUi = "pending-status";
      badge.setAttribute("role", "img");
      const label = node("span", "opa-queue-pending-label");
      const symbol = node("span", "opa-queue-pending-symbol");
      symbol.setAttribute("aria-hidden", "true");
      badge.append(label, symbol);
      body.append(badge);
    }
    text(badge.children[0], "P");
    text(badge.children[1], "✓");
    badge.dataset.marked = "true";
    badge.title = labels.map((label) => label + " marcada").join(" · ");
    badge.setAttribute("aria-label", badge.title);
  }
  function isCollapsed(id, level) {
    return collapsed.has(id) || ((level === 1 || id.startsWith("items/")) && !expanded.has(id));
  }
  function headerFor(group, level, hidden) {
    let header = headers.get(group.id);
    if (!header) {
      header = node("button", "opa-queue-group"); header.type = "button";
      header.dataset.opaQueueUi = "group"; header.dataset.groupId = group.id;
      const label = node("span", "opa-queue-group-label");
      const dot = node("span", "opa-queue-group-unread");
      dot.title = "Mensagens não lidas";
      dot.setAttribute("aria-hidden", "true");
      label.append(node("span", "opa-queue-group-name"), dot);
      header.append(node("span", "opa-queue-chevron"), label, node("span", "opa-queue-group-count"));
      header.addEventListener("click", (event) => {
        event.stopPropagation();
        const next = !isCollapsed(group.id, Number(header.dataset.level));
        if (next) { collapsed.add(group.id); expanded.delete(group.id); }
        else { collapsed.delete(group.id); expanded.add(group.id); }
        void send({ type: "OQ_COLLAPSE", id: group.id, collapsed: next }); schedule();
      });
      headers.set(group.id, header); list.append(header);
    }
    header.dataset.level = String(level);
    header.hidden = hidden;
    header.title = group.label;
    header.setAttribute("aria-expanded", String(!isCollapsed(group.id, level)));
    const [chevron, label, count] = header.children;
    const total = group.entries.length;
    const unread = group.entries.some((entry) => entry.unread);
    text(chevron, isCollapsed(group.id, level) ? "▸" : "▾");
    text(label.firstElementChild, group.label);
    text(count, String(total));
    label.lastElementChild.hidden = !unread;
    header.setAttribute("aria-label", `${group.label}, ${total} atendimento${total === 1 ? "" : "s"}${unread ? ", mensagens não lidas" : ""}`);
    return header;
  }
  function refresh() {
    queued = false; frame = null;
    if (stopped || !ready) return;
    const nextModernList = modernList && document.querySelector(modernList);
    const nextList = nextModernList || document.querySelector(".list .list_dados") || document.querySelector(".list_dados");
    if (nextList !== list) { cleanList(); list = nextList; modern = Boolean(nextModernList); }
    const myQueue = list && inMyQueue();
    if (!myQueue || (!modern && !config.grouping && !config.sort && !config.alerts)) {
      externalPending?.updateMyQueue();
      if (list) cleanList();
      return;
    }
    const entries = readCards();
    externalPending?.updateMyQueue(modern ? entries.map((entry) => entry.id) : undefined);
    const conflict = Boolean(list.querySelector("[data-opalert-group], [data-opalert-tag], .protocolo_sem_interacao, .protocolo_nao_mapeado"));
    if (conflict) {
      cleanList();
      if (!conflictReported) console.warn("Opa! Speed Utils — Desative a OpaAlert e recarregue o Opa! para usar o agrupamento da extensão.");
      conflictReported = true;
      return;
    }
    conflictReported = false;
    const containers = new Set(entries.map((entry) => entry.container));
    for (const [container, record] of records) if (!containers.has(container)) { restoreContainer(container, record); records.delete(container); }
    if (modern) for (const entry of entries) updatePendingStatus(entry);
    if (config.alerts) captureActivity(entries);
    const result = q.plan(entries, config, activity, Date.now(), presetLabels);
    for (const entry of result.entries) updateAlert(entry);
    const organize = config.grouping || config.sort;
    const virtualRows = modern ? [...list.children].filter((row) => row.hasAttribute("data-index")) : [];
    const virtualHeight = Number.parseFloat(list.style.height);
    const partial = organize && hasPartialVirtualRange(virtualRows, virtualHeight);
    const expand = organize && virtualRows.length > 0 && virtualHeight > 0 && (virtualViewport !== null || partial);
    preserveVirtualRange(partial ? virtualRows[0] : null);
    if (expand) expandVirtualViewport(virtualHeight, partial);
    const usedHeaders = new Set();
    if (organize) {
      list.classList.add("opa-queue-managed");
      list.classList.toggle("opa-queue-modern", modern);
      let order = -2147483600;
      if (config.grouping) {
        for (const group of result.groups) {
          const header = headerFor(group, 0, false); header.style.order = String(order++); usedHeaders.add(group.id);
          const parentClosed = isCollapsed(group.id, 0);
          for (const child of group.children) {
            const subheader = headerFor(child, 1, parentClosed); subheader.style.order = String(order++); usedHeaders.add(child.id);
            for (const entry of child.entries) applyPosition(entry, order++, parentClosed || isCollapsed(child.id, 1));
          }
          for (const entry of group.direct) applyPosition(entry, order++, parentClosed);
        }
        for (const entry of result.loose) applyPosition(entry, order++, false);
      } else for (const entry of result.flat) applyPosition(entry, order++, false);
    } else {
      list.classList.remove("opa-queue-managed", "opa-queue-modern");
      for (const [container, record] of records) restorePosition(container, record);
    }
    for (const [id, header] of headers) if (!usedHeaders.has(id)) { header.remove(); headers.delete(id); }
    if (expand) resizeVirtualContent();
    else {
      restoreVirtualViewport();
      if (!organize) unsupportedViewport = null;
    }
  }
  function schedule() {
    if (stopped || queued || !ready) return;
    queued = true; frame = requestAnimationFrame(refresh);
  }
  function applyStorage(key, value) {
    if (key === q.settingsKey) config = q.storedSettings(value);
    else if (key === q.activityKey) {
      const merged = Object.assign(Object.create(null), value || {});
      for (const [id, record] of Object.entries(activity)) if (record.observedAt > (merged[id]?.observedAt || 0)) merged[id] = record;
      activity = merged;
    } else if (key === q.collapsedKey) collapsed = new Set(Array.isArray(value) ? value : []);
    else if (key === q.expandedKey) expanded = new Set(Array.isArray(value) ? value : []);
    else if (key === "opa-todo/presets") presetLabels = Array.isArray(value) ? q.list(value.filter((item) => item && typeof item.label === "string").map((item) => item.label).slice(0, 200)) : [...q.defaultPresetLabels];
    else if (key.startsWith(q.ticketPrefix)) {
      const id = key.slice(q.ticketPrefix.length);
      if (Array.isArray(value)) tickets.set(id, value.filter((task) => task && typeof task.label === "string" && typeof task.done === "boolean"));
      else tickets.delete(id);
    }
  }
  function storageChanged(changes, area) {
    if (area !== "local") return;
    if (buffered) { buffered.push(changes); return; }
    let relevant = false;
    for (const [key, change] of Object.entries(changes)) {
      if (key.startsWith("opa-utils/queue/") || key.startsWith(q.ticketPrefix) || key === "opa-todo/presets" || key === "opa-utils/todo-enabled") {
        applyStorage(key, change.newValue); relevant = true;
      }
    }
    if (relevant) schedule();
  }
  function ownMutation(record) {
    const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    if (!target) return true;
    if (target.closest(owned + ", .opa-todo-card-tasks, .opa-todo-counter, #opa-todo-panel")) return true;
    if (record.type === "childList") {
      const nodes = [...record.addedNodes, ...record.removedNodes];
      if (nodes.length && nodes.every((element) => element.nodeType === 1 && element.matches(owned))) return true;
    }
    if (record.type === "attributes" && record.attributeName === "class") {
      const withoutOurs = (value) => String(value || "").split(/\s+/).filter((name) => name && !["opa-queue-inactive", "opa-queue-unmapped", "opa-queue-managed", "opa-queue-modern", "opa-queue-row-hidden"].includes(name)).sort().join(" ");
      if (withoutOurs(record.oldValue) === withoutOurs(target.className)) return true;
    }
    if (record.type === "attributes" && record.attributeName === "style") {
      const state = records.get(target);
      if (!modern && state && (state.lastOrder !== undefined || state.lastDisplay !== undefined) && (state.lastOrder === undefined || state.lastOrder === target.style.order) && (state.lastDisplay === undefined || state.lastDisplay === target.style.display)) return true;
    }
    return false;
  }
  function relevantMutation(record) {
    const selector = [".list_dados", ".dialog_dados", ".dialog_panel", ".protocolo", '[data-id="meus_atendimentos"]', '[data-id="meus_departamentos"]',
      '[role="button"]', "button", layout?.tutorial("sidebar-user-menu"), layout?.queue, layout?.chat].filter(Boolean).join(", ");
    const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    if (target?.closest(selector)) return true;
    return record.type === "childList" && [...record.addedNodes, ...record.removedNodes].some((element) =>
      element.nodeType === 1 && (element.matches(selector) || element.querySelector(selector)));
  }
  function destroy() {
    if (stopped) return;
    if (pendingActivity.size) flushActivity();
    stopped = true; observer?.disconnect(); clearInterval(timer); clearTimeout(activityTimer);
    if (frame) cancelAnimationFrame(frame);
    chrome.storage.onChanged.removeListener(storageChanged);
    callbacks.forEach((callback) => callback());
    clickTimers.forEach((id) => clearTimeout(id)); clickTimers.clear();
    cleanList();
    if (globalThis.__opaSpeedQueue === instance) delete globalThis.__opaSpeedQueue;
  }
  async function start() {
    chrome.storage.onChanged.addListener(storageChanged);
    try {
      const saved = await chrome.storage.local.get(null);
      if (stopped) return;
      for (const [key, value] of Object.entries(saved)) applyStorage(key, value);
      const initial = buffered; buffered = null;
      for (const changes of initial) storageChanged(changes, "local");
      ready = true;
      if (externalPending) callbacks.push(externalPending.onChange(schedule));
      observer = new MutationObserver((changes) => { if (changes.some((change) => relevantMutation(change) && !ownMutation(change))) schedule(); });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true,
        attributeOldValue: true, attributeFilter: ["class", "style", "data-id", "data-atend-id", "data-time", "hidden", "aria-hidden", "aria-pressed", "aria-selected",
          "itemid", "data-index", "data-tag-names", "data-customer-service-id", "data-message-id", "data-message-date", "data-sender-type", "data-unread-count", "data-unread", "data-pinned", "data-user-name"] });
      timer = setInterval(schedule, 30000);
      const captureAfterClick = (event) => {
        if (event.target instanceof Element && event.target.closest(owned)) { schedule(); return; }
        for (let control = event.target instanceof Element ? event.target : event.target?.parentElement; control && control !== document.body; control = control.parentElement) {
          if (!control.matches('button, [role="button"], [data-id]')) continue;
          const kind = scopeKind(control);
          if (!kind) continue;
          scopeIntent = { kind, control }; departmentWasSelected = false;
          // Restore native visibility before Opa's filter handler inspects its cards.
          cleanList(); break;
        }
        schedule(); const id = setTimeout(() => { clickTimers.delete(id); schedule(); }, 450); clickTimers.add(id);
      };
      document.addEventListener("click", captureAfterClick, true);
      callbacks.push(() => document.removeEventListener("click", captureAfterClick, true));
      const onVisible = () => { if (!document.hidden) schedule(); };
      document.addEventListener("visibilitychange", onVisible); callbacks.push(() => document.removeEventListener("visibilitychange", onVisible));
      schedule();
    } catch (error) { console.warn("Opa! Speed Utils — Fila", error.message); destroy(); }
  }
  const instance = { destroy, refresh: schedule };
  globalThis.__opaSpeedQueue = instance;
  void start();
})();
