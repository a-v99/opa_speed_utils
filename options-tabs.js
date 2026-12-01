"use strict";
(() => {
  const tabs = [...document.querySelectorAll("[data-options-tab]")];
  const panels = [...document.querySelectorAll("[data-options-panel]")];
  const aliases = {
    fila: "fila", "queue-heading": "fila",
    pendencias: "pendencias", "todos-heading": "pendencias",
    videos: "videos", "opa-heading": "videos", "message-heading": "videos",
    "video-title-heading": "videos", "catalog-heading": "videos", "use-heading": "videos",
    mensagens: "mensagens", templates: "mensagens", "templates-heading": "mensagens",
  };
  function fromHash() { return aliases[location.hash.slice(1)] || "fila"; }
  function select(name, focus = false) {
    const selected = tabs.find((tab) => tab.dataset.optionsTab === name) || tabs[0];
    const active = selected.dataset.optionsTab;
    const focusedPanel = panels.find((panel) => panel.contains(document.activeElement));
    if (focus || (focusedPanel && focusedPanel.dataset.optionsPanel !== active)) selected.focus({ preventScroll: true });
    for (const tab of tabs) {
      const current = tab === selected;
      tab.setAttribute("aria-selected", String(current));
      tab.tabIndex = current ? 0 : -1;
    }
    for (const panel of panels) panel.hidden = panel.dataset.optionsPanel !== active;
    if (location.hash !== "#" + active) history.replaceState(null, "", "#" + active);
    const scroller = document.scrollingElement || document.documentElement;
    scroller.scrollTop = 0;
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => select(tab.dataset.optionsTab));
    tab.addEventListener("keydown", (event) => {
      let target;
      if (event.key === "ArrowRight") target = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") target = (index + tabs.length - 1) % tabs.length;
      else if (event.key === "Home") target = 0;
      else if (event.key === "End") target = tabs.length - 1;
      else return;
      event.preventDefault(); select(tabs[target].dataset.optionsTab, true);
    });
  }
  window.addEventListener("hashchange", () => select(fromHash()));
  window.addEventListener("popstate", () => select(fromHash()));
  select(fromHash());
})();
