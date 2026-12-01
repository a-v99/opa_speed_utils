"use strict";
(() => {
  const settingsKey = "opa-utils/queue/settings";
  const activityKey = "opa-utils/queue/activity";
  const pendingStatusLabels = { external: "Pendência externa", customer: "Aguardando resposta do cliente" };
  const collapsedKey = "opa-utils/queue/collapsed";
  const expandedKey = "opa-utils/queue/expanded";
  const defaultPresetLabels = ["Abrir extra setor", "Escalonar", "Abrir cartão", "Validar em base de testes"];
  const ticketPrefix = "opa-todo/ticket/";
  const ticketPattern = /^[a-z\d_-]{1,128}$/i;
  const defaults = {
    defaultsVersion: 1,
    grouping: true, byCount: true, subgroups: true, source: "both", filterMode: "only", items: [...defaultPresetLabels, "Aguardando cartão"],
    priorities: ["Escalonar", "Abrir extra setor", "Abrir cartão", "Aguardando cartão"],
    keepPinned: true, countOrder: "descending", sort: true, unreadFirst: true,
    inactiveFirst: false, alerts: true, inactivityMinutes: 720, ignoredAlerts: [], showUnmapped: true,
    labels: ["Sem pendências", "1 pendência", "2 pendências", "3+ pendências"],
  };
  const key = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
  function list(value, strict = false) {
    if (!Array.isArray(value) || value.length > 200) {
      if (strict) throw new Error("Use no máximo 200 itens por lista.");
      return [];
    }
    const seen = new Set();
    return value.flatMap((item) => {
      if (typeof item !== "string" || !item.trim() || item.trim().length > 160) {
        if (strict) throw new Error("Cada item deve ter entre 1 e 160 caracteres.");
        return [];
      }
      const text = item.trim().normalize("NFC");
      if (seen.has(key(text))) return [];
      seen.add(key(text));
      return [text];
    });
  }
  function settings(raw = {}, strict = false) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      if (strict) throw new Error("Configuração da fila inválida.");
      raw = {};
    }
    const next = { ...defaults, items: [...defaults.items], priorities: [...defaults.priorities], ignoredAlerts: [], labels: [...defaults.labels] };
    for (const name of ["grouping", "byCount", "subgroups", "keepPinned", "sort", "unreadFirst", "inactiveFirst", "alerts", "showUnmapped"]) {
      if (!(name in raw)) continue;
      if (typeof raw[name] !== "boolean") {
        if (strict) throw new Error("Opção inválida: " + name);
      } else next[name] = raw[name];
    }
    for (const [name, allowed] of [["source", ["both", "tasks", "tags"]], ["filterMode", ["ignore", "only"]], ["countOrder", ["ascending", "descending"]]]) {
      if (!(name in raw)) continue;
      if (allowed.includes(raw[name])) next[name] = raw[name];
      else if (strict) throw new Error("Opção inválida: " + name);
    }
    for (const name of ["items", "priorities", "ignoredAlerts"]) if (name in raw) next[name] = list(raw[name], strict);
    if ("inactivityMinutes" in raw) {
      const minutes = Number(raw.inactivityMinutes);
      if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 10080) next.inactivityMinutes = minutes;
      else if (strict) throw new Error("O limite deve estar entre 1 minuto e 168 horas (7 dias).");
    }
    if ("labels" in raw) {
      if (Array.isArray(raw.labels) && raw.labels.length === 4 && raw.labels.every((name) => typeof name === "string" && name.trim() && name.trim().length <= 60)) {
        next.labels = raw.labels.map((name) => name.trim());
      } else if (strict) throw new Error("Informe um nome de até 60 caracteres para cada grupo.");
    }
    return next;
  }
  function storedSettings(raw) {
    const next = settings(raw);
    if (!raw || raw.defaultsVersion === defaults.defaultsVersion) return next;
    // Upgrade the previous standard values once; future explicit choices carry the version.
    if (raw.inactivityMinutes === 420) next.inactivityMinutes = defaults.inactivityMinutes;
    if (raw.inactiveFirst === true) next.inactiveFirst = defaults.inactiveFirst;
    if (raw.labels?.[3] === "3 ou mais pendências") next.labels[3] = defaults.labels[3];
    if (raw.filterMode === "ignore" && Array.isArray(raw.items) && raw.items.length === 0) {
      next.filterMode = "only";
      next.items = list([...defaults.items, ...next.priorities].slice(0, 200));
    }
    return next;
  }
  function rank(label, config) {
    const index = config.priorities.findIndex((item) => key(item) === key(label));
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  }
  function labelsFor(ticket, config) {
    const pending = (ticket.tasks || []).filter((task) => task && task.done === false && typeof task.label === "string");
    return list([
      ...(config.source !== "tags" ? pending.map((task) => task.label) : []),
      ...(config.source !== "tasks" ? ticket.tags || [] : []),
    ].slice(0, 200));
  }
  function subgroup(ticket, config, presetLabels = defaultPresetLabels) {
    const selected = new Set(config.items.map(key));
    const reusable = new Set([...presetLabels, ...config.priorities, ...(config.filterMode === "only" ? config.items : [])].map(key));
    const tasks = (ticket.tasks || []).filter((task) => task && task.done === false && typeof task.label === "string"
      && (String(task.id || "").startsWith("preset:") || reusable.has(key(task.label))));
    const candidates = list([...(config.source !== "tags" ? tasks.map((task) => task.label) : []), ...(config.source !== "tasks" ? ticket.tags || [] : [])].slice(0, 200));
    return candidates.filter((label) => config.filterMode === "only" ? selected.has(key(label)) : !selected.has(key(label)))
      .map((label, index) => ({ label, index }))
      .sort((a, b) => rank(a.label, config) - rank(b.label, config) || a.index - b.index)[0]?.label || "";
  }
  function parseTime(value) {
    if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;
    if (typeof value !== "string" || !value.trim()) return null;
    const text = value.trim();
    if (/^\d{10,13}$/.test(text)) return Number(text) * (text.length === 10 ? 1000 : 1);
    const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (match) {
      const [, day, month, year, hour, minute, second = "0"] = match;
      const time = new Date(+year, +month - 1, +day, +hour, +minute, +second);
      if (time.getFullYear() !== +year || time.getMonth() !== +month - 1 || time.getDate() !== +day || time.getHours() !== +hour || time.getMinutes() !== +minute || time.getSeconds() !== +second) return null;
      return time.getTime();
    }
    // Avoid interpreting a time-only label or a ticket number as a date.
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text)) return null;
    const time = Date.parse(text);
    return Number.isFinite(time) ? time : null;
  }
  function activityStatus(ticket, record, config, now = Date.now()) {
    const ignored = new Set(config.ignoredAlerts.map(key));
    const all = list([...(ticket.tags || []), ...(ticket.tasks || []).filter((task) => task.done === false).map((task) => task.label)].slice(0, 200));
    if (!config.alerts || all.some((label) => ignored.has(key(label)))) return { kind: "none", minutes: 0 };
    const time = parseTime(record?.lastMessageAt);
    if (!time || record?.uncertain || time > now + 60000) return { kind: config.showUnmapped ? "unmapped" : "none", minutes: 0 };
    const minutes = Math.max(0, Math.floor((now - time) / 60000));
    return { kind: minutes >= config.inactivityMinutes ? "inactive" : "none", minutes };
  }
  function duration(minutes) {
    if (minutes < 60) return minutes + "min";
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const rest = minutes % 60;
    return [days ? days + "d" : "", hours ? hours + "h" : "", !days && rest ? rest + "min" : ""].filter(Boolean).join(" ");
  }
  function compare(a, b, config) {
    if (!config.sort) return a.order - b.order || a.index - b.index;
    if (config.unreadFirst && a.unread !== b.unread) return Number(b.unread) - Number(a.unread);
    if (config.inactiveFirst && (a.status.kind === "inactive") !== (b.status.kind === "inactive")) return Number(b.status.kind === "inactive") - Number(a.status.kind === "inactive");
    const priority = a.priorityRank - b.priorityRank;
    if (priority) return priority;
    if (config.inactiveFirst && a.status.kind === "inactive" && b.status.kind === "inactive" && a.status.minutes !== b.status.minutes) return b.status.minutes - a.status.minutes;
    return a.order - b.order || a.index - b.index;
  }
  function plan(tickets, raw, activity = {}, now = Date.now(), presetLabels = defaultPresetLabels) {
    const config = settings(raw);
    const entries = tickets.map((ticket, index) => ({ ...ticket, index, unread: Boolean(ticket.unread), pinned: Boolean(ticket.pinned), order: Number.isFinite(ticket.order) ? ticket.order : index,
      count: (ticket.tasks || []).filter((task) => task.done === false).length,
      status: activityStatus(ticket, activity[ticket.id], config, now), groupLabel: subgroup(ticket, config, presetLabels),
      priorityRank: Math.min(Number.MAX_SAFE_INTEGER, ...labelsFor(ticket, config).map((label) => rank(label, config))) }));
    const groups = [];
    const pinned = config.keepPinned ? entries.filter((entry) => entry.pinned) : [];
    if (pinned.length && config.grouping) groups.push({ id: "pinned", label: "Fixados", entries: pinned, direct: pinned, children: [] });
    const rest = config.keepPinned ? entries.filter((entry) => !entry.pinned) : entries;
    let loose = [];
    function children(members, parentId) {
      const groupsByLabel = new Map();
      for (const entry of members) {
        if (!entry.groupLabel) continue;
        const label = entry.groupLabel;
        const id = parentId + "/item:" + key(label);
        if (!groupsByLabel.has(id)) groupsByLabel.set(id, { id, label, entries: [], direct: [], children: [] });
        groupsByLabel.get(id).entries.push(entry);
      }
      return [...groupsByLabel.values()].map((group) => ({ ...group, direct: group.entries })).sort((a, b) =>
        rank(a.label, config) - rank(b.label, config) || a.label.localeCompare(b.label, "pt-BR"));
    }
    if (config.grouping && config.byCount) {
      const counts = config.countOrder === "ascending" ? [0, 1, 2, 3] : [3, 2, 1, 0];
      for (const count of counts) {
        const members = rest.filter((entry) => Math.min(3, entry.count) === count);
        if (members.length) groups.push({ id: "count:" + count, label: config.labels[count], entries: members,
          direct: config.subgroups ? members.filter((entry) => !entry.groupLabel) : members,
          children: config.subgroups && members.length ? children(members, "count:" + count) : [] });
      }
    } else if (config.grouping && config.subgroups) {
      groups.push(...children(rest, "items")); loose = rest.filter((entry) => !entry.groupLabel);
    } else if (config.grouping && rest.length) groups.push({ id: "all", label: "Atendimentos", entries: rest, direct: rest, children: [] });
    for (const group of groups) {
      group.entries.sort((a, b) => group.id === "pinned" ? a.order - b.order || a.index - b.index : compare(a, b, config));
      group.children.forEach((child) => child.entries.sort((a, b) => compare(a, b, config)));
      group.direct.sort((a, b) => group.id === "pinned" ? a.order - b.order || a.index - b.index : compare(a, b, config));
    }
    const flat = [...pinned.sort((a, b) => a.order - b.order || a.index - b.index), ...rest.sort((a, b) => compare(a, b, config))];
    loose.sort((a, b) => compare(a, b, config));
    return { groups, entries, flat, loose };
  }
  globalThis.OpaQueue = { settingsKey, activityKey, pendingStatusLabels,
    collapsedKey, expandedKey, defaultPresetLabels, ticketPrefix, ticketPattern, defaults, key, list, settings,
    storedSettings, rank, labelsFor, subgroup, parseTime, activityStatus, duration, plan };
})();
