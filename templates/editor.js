"use strict";
(() => {
  const blocks = new Set(["DIV", "P", "LI", "UL", "OL", "BLOCKQUOTE", "PRE", "H1", "H2", "H3"]);
  const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const parentOf = (node) => node.parentElement || node.getRootNode()?.host || null;
  function richRoot(element) {
    let editor = null;
    for (let node = element; node; node = node.parentElement) {
      const value = node.getAttribute("contenteditable")?.toLowerCase();
      if (value === "false") return editor;
      if (["", "true", "plaintext-only"].includes(value)) editor = node;
    }
    return editor || (document.designMode?.toLowerCase() === "on" ? document.body : null);
  }
  function editorFor(target) {
    const element = target?.nodeType === 1 ? target : target?.parentElement;
    if (!element) return null;
    const editor = element.closest("textarea, input") || richRoot(element);
    if (!editor || !editor.isConnected || editor.getClientRects().length === 0) return null;
    for (let node = editor; node; node = parentOf(node)) {
      if (node.matches('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"], [aria-readonly="true"]')) return null;
    }
    const style = window.getComputedStyle(editor);
    if (style.visibility === "hidden" || style.visibility === "collapse") return null;
    if (editor.matches("textarea, input")) {
      return editor.matches(":read-write") ? editor : null;
    }
    return editor;
  }
  function selectionFor(editor) {
    const root = editor.getRootNode();
    return root !== document && typeof root.getSelection === "function" ? root.getSelection() : window.getSelection();
  }
  function focused(editor) {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active === editor || editor.contains(active);
  }
  function model(root) {
    let text = "";
    const segments = [];
    const boundaries = new Map();
    const newline = () => { if (text && !text.endsWith("\n")) text += "\n"; };
    function visit(node, outer = false) {
      if (node.nodeType === 3) {
        const start = text.length; text += node.data;
        segments.push({ node, start, end: text.length }); return;
      }
      if (node.nodeType !== 1 || ["SCRIPT", "STYLE"].includes(node.nodeName)) return;
      if (node.nodeName === "BR") { text += "\n"; return; }
      const block = !outer && blocks.has(node.nodeName);
      if (block) newline();
      const points = [text.length]; boundaries.set(node, points);
      for (const child of node.childNodes) { visit(child); points.push(text.length); }
      if (block) newline();
    }
    visit(root, true);
    function offset(node, at) {
      if (node.nodeType === 3) {
        const segment = segments.find((part) => part.node === node);
        return segment ? segment.start + at : null;
      }
      return boundaries.get(node)?.[at] ?? null;
    }
    function point(at) {
      const segment = segments.find((part) => at >= part.start && at < part.end);
      return segment ? { node: segment.node, offset: at - segment.start } : null;
    }
    return { text, offset, point };
  }
  function context(editor) {
    if (editorFor(editor) !== editor) return null;
    if (editor.matches("textarea, input")) {
      const { value, selectionStart: at, selectionEnd } = editor;
      if (at !== selectionEnd) return null;
      if (at === null) return { editor, before: value, after: "", plain: true, wholeValue: true };
      return { editor, before: value.slice(0, at), after: value.slice(at), at, plain: true };
    }
    const selection = selectionFor(editor);
    if (!selection || selection.rangeCount !== 1 || !selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.startContainer) && range.startContainer !== editor) return null;
    const data = model(editor);
    const at = data.offset(range.endContainer, range.endOffset);
    if (at === null) return null;
    return { editor, before: data.text.slice(0, at), after: data.text.slice(at), at, data, caret: range.cloneRange(), plain: false };
  }
  function replace(ctx, matched) {
    const { editor } = ctx;
    if (editorFor(editor) !== editor || !focused(editor)) return false;
    // Single-line HTML inputs strip line breaks; keep words separated there.
    let text = editor.tagName === "INPUT" ? matched.item.text.replace(/\r?\n/g, " ") : matched.item.text;
    const before = ctx.plain ? editor.value : editor.innerHTML;
    let range;
    if (ctx.wholeValue) {
      // Without a caret position, only replace a command occupying the entire input.
      if (matched.start !== 0 || before !== ctx.before) return false;
      const probe = editor.cloneNode(false);
      setInputValue.call(probe, text);
      if (!probe.value) return false;
      text = probe.value;
      editor.select();
    } else if (ctx.plain) editor.setSelectionRange(ctx.at - matched.length, ctx.at);
    else {
      const start = ctx.data.point(ctx.at - matched.length);
      if (!start) return false;
      range = ctx.caret.cloneRange(); range.setStart(start.node, start.offset);
      if (range.toString() !== ctx.before.slice(-matched.length) || range.cloneContents().querySelector('[contenteditable="false"]')) return false;
      const selection = selectionFor(editor); selection.removeAllRanges(); selection.addRange(range);
    }
    let gotInput = false;
    const seen = () => { gotInput = true; };
    editor.addEventListener("input", seen);
    try {
      if (typeof document.execCommand === "function") {
        try {
          if (!ctx.plain && text.includes("\n")) {
            // Escaped text plus BR keeps blank lines exact in pre-wrap editors and participates in native undo.
            const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
            document.execCommand("insertHTML", false, escaped);
          } else document.execCommand("insertText", false, text);
        } catch { /* Use a range replacement when native editing is unavailable. */ }
      }
      const unchanged = (ctx.plain ? editor.value : editor.innerHTML) === before;
      if (!gotInput && unchanged) {
        if (editorFor(editor) !== editor) return false;
        if (ctx.wholeValue) setInputValue.call(editor, text);
        else if (ctx.plain) editor.setRangeText(text, ctx.at - matched.length, ctx.at, "end");
        else {
          if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return false;
          const fragment = document.createDocumentFragment();
          const lines = text.split("\n");
          lines.forEach((line, index) => { if (index) fragment.append(document.createElement("br")); fragment.append(document.createTextNode(line)); });
          const last = fragment.lastChild;
          range.deleteContents(); range.insertNode(fragment); range.setStartAfter(last); range.collapse(true);
          const selection = selectionFor(editor); selection.removeAllRanges(); selection.addRange(range);
        }
      }
      if (!gotInput) {
        let event;
        try { event = new InputEvent("input", { bubbles: true, composed: true, inputType: "insertReplacementText", data: text }); }
        catch { event = new Event("input", { bubbles: true, composed: true }); }
        editor.dispatchEvent(event);
      }
      return true;
    } finally { editor.removeEventListener("input", seen); }
  }
  globalThis.SpeedTemplatesEditor = { editorFor, model, context, replace };
})();
