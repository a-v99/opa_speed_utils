"use strict";

(() => {
  if (globalThis.__opaSpeedAtendimento) return;
  const layout = globalThis.OpaLayout;
  const reasonInput = "select#select_motivos";
  let highlightedReason = null;
  let headerTools = null;
  let headerRow = null;
  let header = null;
  const copyTimers = new Set();

  function visible(element) {
    return element && element.getClientRects().length > 0
      && getComputedStyle(element).visibility === "visible";
  }

  function highlight(previous, current, className) {
    if (previous !== current) previous?.classList.remove(className);
    if (current && !current.classList.contains(className)) current.classList.add(className);
    return current;
  }

  function missingModernReason() {
    if (!layout) return null;
    const reasons = document.querySelector(`${layout.chat} ${layout.tutorial("chat-panel-reasons")}`);
    if (!reasons?.querySelector('button[aria-expanded="true"]') || !visible(reasons)) return null;
    const empty = [...reasons.querySelectorAll("p, span")].find((node) => visible(node)
      && /^(?:nenhum motivo(?: vinculado| informado| cadastrado)?|sem motivos?)[.!]?$/i.test(node.textContent.trim()));
    return empty ? reasons : null;
  }

  async function copyText(value) {
    if (globalThis.SpeedVideosView?.copyText) return SpeedVideosView.copyText(value);
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
    const active = document.activeElement;
    const input = document.createElement("textarea");
    input.value = value;
    input.style.cssText = "position:fixed;left:-10000px;top:0";
    document.body.append(input); input.focus({ preventScroll: true }); input.select();
    let copied;
    try { copied = document.execCommand("copy"); }
    finally { input.remove(); active?.focus({ preventScroll: true }); }
    if (!copied) throw new Error("Não foi possível copiar. Tente novamente.");
  }

  function makeProtocolButton() {
    const label = "Protocolo";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "opa-atendimento-copy";
    button.dataset.kind = "protocol";
    const caption = document.createElement("span"); caption.className = "opa-atendimento-copy-label";
    const value = document.createElement("span"); value.className = "opa-atendimento-copy-value";
    button.append(caption, value);
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      const thread = document.querySelector(layout.chat);
      if (!thread || thread.dataset.customerServiceId !== button.dataset.ticketId) { refresh(); return; }
      const value = layout.protocol(thread);
      if (!value) { refresh(); return; }
      try {
        await copyText(value);
        if (button.dataset.value !== value || button.dataset.ticketId !== thread.dataset.customerServiceId) return;
        button.dataset.copyState = "copied";
        caption.textContent = "Copiado";
        button.setAttribute("aria-label", label + " copiado");
      } catch (error) {
        button.dataset.copyState = "error";
        caption.textContent = "Tente novamente";
        button.title = error.message;
      }
      const timer = setTimeout(() => {
        copyTimers.delete(timer);
        delete button.dataset.copyState;
        refresh();
      }, 1600);
      copyTimers.add(timer);
    });
    return button;
  }

  function clearHeader() {
    headerTools?.remove();
    headerRow?.classList.remove("opa-atendimento-header-row");
    header?.classList.remove("opa-atendimento-header");
    headerTools = null; headerRow = null; header = null;
  }

  function refreshHeader() {
    if (!layout) return;
    const thread = document.querySelector(layout.chat);
    const nextHeader = thread?.querySelector(layout.tutorial("chat-header"));
    const nextRow = nextHeader?.firstElementChild;
    if (!nextRow) { clearHeader(); return; }
    if (nextRow !== headerRow) {
      clearHeader();
      header = nextHeader; headerRow = nextRow;
      header.classList.add("opa-atendimento-header");
      headerRow.classList.add("opa-atendimento-header-row");
      headerTools = document.createElement("div");
      headerTools.className = "opa-atendimento-header-copy";
      headerTools.append(makeProtocolButton());
    }
    const controls = headerRow.lastElementChild;
    if (headerTools.parentElement !== headerRow) headerRow.insertBefore(headerTools, controls);
    const button = headerTools.firstElementChild;
    const value = layout.protocol(thread);
    if (button.dataset.value !== value || button.dataset.ticketId !== thread.dataset.customerServiceId) delete button.dataset.copyState;
    button.dataset.ticketId = thread.dataset.customerServiceId;
    button.dataset.value = value;
    button.disabled = !value;
    if (button.lastElementChild.textContent !== value) button.lastElementChild.textContent = value;
    if (!button.dataset.copyState) {
      if (button.firstElementChild.textContent !== "Protocolo") button.firstElementChild.textContent = "Protocolo";
      button.title = value ? "Copiar protocolo " + value : "Protocolo indisponível neste atendimento.";
      button.setAttribute("aria-label", button.title);
    }
  }

  function refresh() {
    if (document.hidden) return;
    refreshHeader();
    const panels = document.querySelectorAll('.dialog_panel[data-id]:not([data-id=""])');
    const panel = Array.from(panels).find(visible);

    const reasons = panel?.querySelector("#dialogPanelMotivos");
    const select = reasons?.querySelector(reasonInput);
    const linkedReason = reasons?.querySelector(":scope > .motivo")?.textContent.trim();
    const missingReason = select?.selectedIndex >= 0 && visible(select.form) && !linkedReason && !select.value;
    highlightedReason = highlight(highlightedReason, missingReason ? select : missingModernReason(), "opa-atendimento-sem-motivo");

  }

  document.addEventListener("change", (event) => {
    if (event.target instanceof Element && event.target.matches(reasonInput)) {
      requestAnimationFrame(refresh);
    }
  }, true);
  document.addEventListener("visibilitychange", refresh);
  // Select2 and updates from Opa! can change field properties without a native change event.
  setInterval(refresh, 500);
  globalThis.__opaSpeedAtendimento = { refresh };
  refresh();
})();
