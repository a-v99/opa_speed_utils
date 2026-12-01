"use strict";
(() => {
  const origin = "https://suporte.ixcsoft.com.br";
  if (location.origin !== origin || window.top !== window || globalThis.OpaExternalPending) return;

  const records = new Map();
  const names = new Map();
  const ports = new Set();
  const listeners = new Set();
  const maxRecords = 1500;
  const markFields = { external: "marked", customer: "waiting" };
  const details = ["protocol", "client", "sector", "agentId"];
  const visibleFields = [...details, "closed"];
  const validId = (value) => typeof value === "string" && /^[a-z\d_-]{1,128}$/i.test(value);
  const label = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
  const nameKey = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
  const profileName = () => document.querySelector('[data-tutorial="sidebar-user-menu"][data-user-name]')?.dataset.userName.trim() || "";
  let profile = "";
  let agentId = "";
  let refreshTimer;

  function readItem(input) {
    if (!input || !validId(input.id)) return null;
    const item = { id: input.id };
    if (Number.isFinite(input.at) && input.at > 0 && input.at <= Date.now() + 60000) item.at = input.at;
    if (input.closed === true) return { ...item, closed: true };
    const protocol = label(input.protocol, 128);
    if (protocol) item.protocol = protocol;
    if (input.closed === false) item.closed = false;
    for (const field of Object.values(markFields)) {
      if (typeof input[field] === "boolean") item[field] = input[field];
    }
    if (!protocol && item.marked === undefined && item.waiting === undefined) return null;
    if (input.agentId === null || validId(input.agentId)) item.agentId = input.agentId;
    for (const [key, limit] of [["agentName", 160], ["client", 160], ["sector", 120]]) {
      const value = label(input[key], limit);
      if (value) item[key] = value;
    }
    return item;
  }

  function applyItem(item, order, change) {
    const previous = records.get(item.id);
    const olderDate = item.at && previous?.at && item.at < previous.at;
    const olderResponse = previous && order < previous.order;
    const freshDetails = !olderDate && !olderResponse;
    if (item.closed) {
      if (!freshDetails) return false;
      records.delete(item.id);
      records.set(item.id, { id: item.id, at: item.at ?? previous?.at, closed: true, order });
      return !previous?.closed;
    }
    if (previous?.closed && (!freshDetails || item.closed !== false)) return false;

    const { marked, waiting, agentName, ...metadata } = item;
    const next = freshDetails ? { ...previous, ...metadata, order } : { ...previous };
    // A queue response can supply the missing details of an already observed status change.
    for (const field of details) {
      if (next[field] === undefined && metadata[field] !== undefined) next[field] = metadata[field];
    }
    let changed = !previous || visibleFields.some((field) => previous[field] !== next[field]);
    const agentId = item.agentId ?? next.agentId;
    if (agentId && agentName && (freshDetails || !names.has(agentId)) && names.get(agentId) !== agentName) {
      names.set(agentId, agentName);
      changed = true;
    }

    next.marks = { ...previous?.marks };
    for (const [kind, value] of [["external", marked], ["customer", waiting]]) {
      if (value === undefined || (olderDate && !change)) continue;
      const saved = next.marks[kind];
      // A repeated queue snapshot must not outrank an in-flight marking operation.
      if (saved && (order < saved.order || (saved.value === value && !change))) continue;
      next.marks[kind] = { value, order };
      if (saved?.value !== value) changed = true;
    }
    if (changed) records.delete(item.id);
    records.set(item.id, next);
    return changed;
  }

  function updateMyQueue(ids = []) {
    const current = profileName();
    let owner = current === profile ? agentId : "";
    if (current && !owner && ids.length) {
      // Resolve the account with ownership from Opa's own queue, even when a colleague shares the profile name.
      const key = nameKey(current);
      const matches = new Set();
      for (const id of ids) {
        const item = records.get(id);
        if (item?.agentId && !item.closed && nameKey(names.get(item.agentId) || "") === key) matches.add(item.agentId);
      }
      if (matches.size === 1) owner = matches.values().next().value;
    }
    if (owner === agentId && current === profile) return;
    profile = current;
    agentId = owner;
    notify();
  }

  function snapshot() {
    const identified = Boolean(agentId && profile === profileName());
    const items = [...records.values()].filter((item) => identified && !item.closed && item.protocol && item.agentId === agentId)
      .reverse().map(({ id, protocol, marks, client, sector }) => {
        const external = marks?.external?.value;
        const customer = marks?.customer?.value;
        const marked = external === true || customer === true ? true : external === false && customer === false ? false : undefined;
        return { id, protocol, marked, external, customer, client, sector };
      });
    return { received: records.size > 0, identified, items };
  }

  function sendSnapshot(port, state) {
    try { port.postMessage(state); }
    catch { ports.delete(port); }
  }

  function refreshSnapshots() {
    if (ports.size && refreshTimer === undefined) {
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        const state = snapshot();
        for (const port of ports) sendSnapshot(port, state);
      }, 50);
    }
  }

  function notify() {
    for (const listener of listeners) listener();
    refreshSnapshots();
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== window || event.origin !== origin || data?.source !== "opa-speed-utils/external-pending"
      || !Number.isSafeInteger(data.order) || data.order < 1
      || !Array.isArray(data.items) || data.items.length > maxRecords) return;
    let changed = false;
    for (const input of data.items) {
      const item = readItem(input);
      if (!item) continue;
      if (applyItem(item, data.order, data.change === true)) changed = true;
    }
    while (records.size > maxRecords) records.delete(records.keys().next().value);
    while (names.size > maxRecords) names.delete(names.keys().next().value);
    if (changed) notify();
  });

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "opa-external-pending" || port.sender?.id !== chrome.runtime.id
      || port.sender.url !== chrome.runtime.getURL("popup.html")) return;
    port.onDisconnect.addListener(() => ports.delete(port));
    port.onMessage.addListener((message) => {
      if (message?.type !== "subscribe") return;
      ports.add(port);
      sendSnapshot(port, snapshot());
    });
  });

  globalThis.OpaExternalPending = {
    updateMyQueue,
    protocol(id) {
      const item = records.get(id);
      if (agentId && item?.agentId === agentId && profile === profileName()) return item.protocol;
    },
    status(id, kind) {
      const item = records.get(id);
      if (!agentId || item?.agentId !== agentId) return;
      return item.closed ? false : item.marks?.[kind]?.value;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
