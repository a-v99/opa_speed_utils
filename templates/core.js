"use strict";
(() => {
  const prefix = "opa-utils/templates/item/";
  const settingsKey = "opa-utils/templates/settings";
  const maxText = 100000;
  const idPattern = /^[a-z\d_-]{1,128}$/i;
  const defaults = { enabled: true, trigger: "immediate" };
  function command(value) {
    if (typeof value !== "string") throw new Error("Informe um comando começando com ponto.");
    const normalized = value.trim().normalize("NFC").toLowerCase();
    if (normalized.length > 64 || !/^\.[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(normalized)) {
      throw new Error("Use um ponto seguido de letras ou números. Hífen e sublinhado também são aceitos, até 64 caracteres.");
    }
    return normalized;
  }
  function input(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Template inválido.");
    if (typeof value.name !== "string" || !value.name.trim() || value.name.trim().length > 120) throw new Error("Informe um nome de até 120 caracteres.");
    if (typeof value.text !== "string" || !value.text.trim() || value.text.length > maxText) throw new Error("Informe o texto da mensagem, com até 100.000 caracteres.");
    if (value.enabled !== undefined && typeof value.enabled !== "boolean") throw new Error("Estado do template inválido.");
    return { name: value.name.trim().normalize("NFC"), command: command(value.command), text: value.text.replace(/\r\n?/g, "\n"), enabled: value.enabled !== false };
  }
  function storedInput(value) {
    if (typeof value?.command === "string") {
      const old = value.command.trim();
      if (old.startsWith("/")) return input({ ...value, command: "." + old.slice(1) });
    }
    return input(value);
  }
  function commandsConflict(first, second) { return first.startsWith(second) || second.startsWith(first); }
  function conflict(items, candidate, exceptId) {
    return items.find((item) => item.id !== exceptId && commandsConflict(item.command, candidate));
  }
  function settings(value = {}) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Configuração dos templates inválida.");
    if (value.enabled !== undefined && typeof value.enabled !== "boolean") throw new Error("Ativação dos templates inválida.");
    if (value.trigger !== undefined && !["immediate", "delimiter"].includes(value.trigger)) throw new Error("Modo de expansão inválido.");
    return { enabled: value.enabled ?? defaults.enabled, trigger: value.trigger ?? defaults.trigger };
  }
  function records(saved) {
    const items = [];
    for (const [key, value] of Object.entries(saved || {})) {
      if (!key.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      try {
        if (!idPattern.test(id) || value?.id !== id || !Number.isSafeInteger(value.revision) || value.revision < 1) continue;
        const fields = storedInput(value);
        items.push({ id, ...fields, revision: value.revision, createdAt: Number(value.createdAt) || 0, updatedAt: Number(value.updatedAt) || 0 });
      } catch { /* A malformed entry must not prevent the other commands from loading. */ }
    }
    return items.sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.command.localeCompare(b.command));
  }
  function index(items) {
    const byCommand = new Map();
    for (const item of items) if (item.enabled) byCommand.set(item.command, item);
    return { byCommand, commands: [...byCommand.keys()] };
  }
  function match(before, after, lookup, force = false) {
    const next = (after || "").codePointAt(0);
    if (typeof before !== "string" || /[\p{L}\p{N}\p{M}_-]/u.test(next === undefined ? "" : String.fromCodePoint(next))) return null;
    const found = before.match(/(?:^|[\s(\[{])(\.[\p{L}\p{N}\p{M}_-]{1,126})$/u);
    if (!found) return null;
    let normalized;
    try { normalized = command(found[1]); } catch { return null; }
    const item = lookup.byCommand.get(normalized);
    if (!item || (!force && lookup.commands.some((candidate) => candidate !== normalized && candidate.startsWith(normalized)))) return null;
    return { item, length: found[1].length, start: before.length - found[1].length };
  }
  function search(items, query) {
    const fold = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const words = fold(query || "").split(/\s+/).filter(Boolean);
    return items.filter((item) => words.every((word) => fold(item.name + " " + item.command + " " + item.text).includes(word)));
  }
  function backup(items) {
    return { format: "opa-speed-utils/templates", version: 1, templates: items.map(({ name, command, text, enabled }) => ({ name, command, text, enabled })) };
  }
  function imported(value) {
    if (!value || value.format !== "opa-speed-utils/templates" || value.version !== 1 || !Array.isArray(value.templates) || value.templates.length > 10000) throw new Error("Selecione um arquivo de templates exportado pela Opa! Speed Utils.");
    if (JSON.stringify(value).length > 8000000) throw new Error("Este arquivo é grande demais para importar de uma vez.");
    return value.templates.map(storedInput);
  }
  globalThis.SpeedTemplates = { prefix, settingsKey, maxText, idPattern, defaults, command, input, commandsConflict, conflict, settings, records, index, match, search, backup, imported };
})();
