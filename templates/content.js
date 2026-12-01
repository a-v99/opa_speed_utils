"use strict";
(() => {
  if (globalThis.__opaSpeedTemplates) return;
  const c = SpeedTemplates; const e = SpeedTemplatesEditor;
  const saved = Object.create(null);
  const pending = new WeakSet();
  const composing = new WeakSet();
  const timers = new Set();
  let settings = { ...c.defaults };
  let lookup = c.index([]);
  let stopped = false;
  let expanding = false;
  let buffered = [];
  function rebuild() {
    lookup = c.index(c.records(saved));
    try { settings = c.settings(saved[c.settingsKey]); } catch { settings = { ...c.defaults }; }
  }
  function apply(changes) {
    for (const [key, value] of Object.entries(changes)) {
      if (key === c.settingsKey || key.startsWith(c.prefix)) {
        if (value.newValue === undefined) delete saved[key]; else saved[key] = value.newValue;
      }
    }
    rebuild();
  }
  function storageChanged(changes, area) {
    if (area !== "local" || !Object.keys(changes).some((key) => key === c.settingsKey || key.startsWith(c.prefix))) return;
    if (buffered) buffered.push(changes); else apply(changes);
  }
  function expand(editor, force = false) {
    if (stopped || expanding || !settings.enabled || composing.has(editor) || !force && settings.trigger !== "immediate") return false;
    const context = e.context(editor);
    if (!context) return false;
    const matched = c.match(context.before, context.after, lookup, force);
    if (!matched) return false;
    expanding = true;
    try { return e.replace(context, matched); }
    finally { expanding = false; }
  }
  function schedule(editor) {
    if (!editor || pending.has(editor) || stopped || expanding) return;
    pending.add(editor);
    // Let the site finish handling the original input before applying the replacement.
    const timer = setTimeout(() => { timers.delete(timer); pending.delete(editor); expand(editor); }, 0);
    timers.add(timer);
  }
  function eventEditor(event) { return e.editorFor(event.composedPath?.()[0] || event.target); }
  function onInput(event) {
    if (expanding || event.isComposing || event.inputType && !["insertText", "insertCompositionText"].includes(event.inputType)) return;
    schedule(eventEditor(event));
  }
  function onKey(event) {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey
      || ![" ", "Tab", "Enter"].includes(event.key) || event.shiftKey && event.key !== " ") return;
    const editor = eventEditor(event);
    if (editor && expand(editor, true)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }
  function compositionStart(event) { const editor = eventEditor(event); if (editor) composing.add(editor); }
  function compositionEnd(event) { const editor = eventEditor(event); if (editor) { composing.delete(editor); schedule(editor); } }
  function destroy() {
    if (stopped) return;
    stopped = true;
    timers.forEach((timer) => clearTimeout(timer)); timers.clear();
    chrome.storage.onChanged.removeListener(storageChanged);
    document.removeEventListener("input", onInput, true); document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("compositionstart", compositionStart, true); document.removeEventListener("compositionend", compositionEnd, true);
    if (globalThis.__opaSpeedTemplates === instance) delete globalThis.__opaSpeedTemplates;
  }
  async function start() {
    chrome.storage.onChanged.addListener(storageChanged);
    try {
      const values = await chrome.storage.local.get(null);
      if (stopped) return;
      for (const [key, value] of Object.entries(values)) if (key === c.settingsKey || key.startsWith(c.prefix)) saved[key] = value;
      rebuild();
      const changes = buffered; buffered = null; for (const change of changes) apply(change);
      document.addEventListener("input", onInput, true); document.addEventListener("keydown", onKey, true);
      document.addEventListener("compositionstart", compositionStart, true); document.addEventListener("compositionend", compositionEnd, true);
    } catch (error) { console.warn("Opa! Speed Utils — Mensagens", error.message); destroy(); }
  }
  const instance = { destroy }; globalThis.__opaSpeedTemplates = instance;
  void start();
})();
