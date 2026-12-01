"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "../..");
const source = (name) => fs.readFileSync(path.join(root, name), "utf8");
const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
function hook() {
  const listeners = new Set();
  return { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn), emit: (...args) => { for (const fn of [...listeners]) fn(...args); }, listeners };
}
function worker(initial = {}) {
  const values = clone(initial); const onChanged = hook(); const messages = hook(); const opened = [];
  let rejectWrites = false; let queue = Promise.resolve();
  const storage = {
    get: async (keys) => keys == null ? clone(values) : Object.fromEntries((typeof keys === "string" ? [keys] : keys).filter((key) => key in values).map((key) => [key, clone(values[key])])),
    set: async (patch) => {
      if (rejectWrites) throw new Error("QUOTA_BYTES quota exceeded");
      const changes = {};
      for (const [key, value] of Object.entries(patch)) { changes[key] = { oldValue: clone(values[key]), newValue: clone(value) }; values[key] = clone(value); }
      onChanged.emit(changes, "local");
    },
    remove: async (key) => { const oldValue = values[key]; delete values[key]; onChanged.emit({ [key]: { oldValue } }, "local"); },
  };
  const chrome = { runtime: { id: "templates-test", getURL: (name) => "chrome-extension://templates-test/" + name, onMessage: messages },
    storage: { local: storage, onChanged }, tabs: { create: async (tab) => { opened.push(tab); return { id: 1 }; } } };
  const context = vm.createContext({ chrome, console, URL, crypto: webcrypto, core: { opaOrigin: "https://suporte.ixcsoft.com.br" },
    serial: (action) => { const next = queue.then(action); queue = next.catch(() => {}); return next; } });
  for (const name of ["pendencias/settings.js", "utils-background.js", "pendencias/background.js", "organization/core.js", "organization/background.js", "templates/core.js", "templates/background.js"]) vm.runInContext(source(name), context, { filename: name });
  function send(message, sender = { id: "templates-test", url: "chrome-extension://templates-test/options.html" }) {
    return new Promise((resolve, reject) => {
      let handled = false;
      for (const listener of messages.listeners) if (listener(message, sender, resolve) === true) handled = true;
      if (!handled) reject(new Error("Message not handled: " + message.type));
    });
  }
  return { values, storage, onChanged, send, opened, rejectWrites: (value) => { rejectWrites = value; } };
}
const editorHTML = '<div id="input_envio_msg" contenteditable="true"></div><textarea id="message_agent_smith_v2"></textarea><textarea id="notes"></textarea><input id="search">';
function page(worker, { html = editorHTML, file, url = "https://suporte.ixcsoft.com.br/atendente" } = {}) {
  const dom = new JSDOM(file ? source(file) : html, { url: file ? "chrome-extension://templates-test/" + file + "#mensagens" : url, runScripts: "outside-only", pretendToBeVisual: true });
  const win = dom.window;
  win.chrome = { storage: { local: worker.storage, onChanged: worker.onChanged }, runtime: { id: "templates-test", sendMessage: (message) => worker.send(message) } };
  win.SpeedVideosView = { send: async (message) => { const response = await worker.send(message); if (!response?.ok) throw new Error(response?.error || "Failed"); return response; } };
  win.HTMLElement.prototype.getClientRects = function () { return this.closest('[hidden], [aria-hidden="true"]') ? [] : [{ width: 300, height: 100 }]; };
  const run = (name) => vm.runInContext(source(name), dom.getInternalVMContext(), { filename: name });
  run("templates/core.js");
  const settle = (milliseconds = 15) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  function caret(node, offset) {
    const element = node.nodeType === 1 ? node : node.parentElement;
    const editor = win.SpeedTemplatesEditor?.editorFor(element) || element;
    editor.focus();
    if (editor.matches("textarea, input")) { editor.setSelectionRange(offset, offset); return; }
    const range = win.document.createRange(); range.setStart(node, offset); range.collapse(true); const selection = win.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  }
  function input(value, { at = value.length, type = "insertText", target = win.document.getElementById("input_envio_msg"), composing = false } = {}) {
    if (target.matches("textarea, input")) {
      target.value = value; target.focus();
      if (target.selectionStart !== null) target.setSelectionRange(at, at);
    }
    else { target.textContent = value; caret(target.firstChild || target, target.firstChild ? at : 0); }
    target.dispatchEvent(new win.InputEvent("input", { bubbles: true, composed: true, inputType: type, data: value, isComposing: composing }));
  }
  function key(value, options = {}) {
    const target = options.target || win.document.getElementById("input_envio_msg");
    const event = new win.KeyboardEvent("keydown", { key: value, bubbles: true, composed: true, cancelable: true, ...options }); target.dispatchEvent(event); return event;
  }
  return { window: win, document: win.document, run, settle, caret, input, key,
    close: () => { win.__opaSpeedTemplates?.destroy(); win.close(); } };
}
async function save(worker, command, text = "Texto de exemplo", name = command, enabled = true) {
  const result = await worker.send({ type: "ST_SAVE", template: { name, command, text, enabled } });
  if (!result.ok) throw new Error(result.error); return result.item;
}
module.exports = { worker, page, save, source, clone };
