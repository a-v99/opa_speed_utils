"use strict";
(() => {
  if (globalThis.OpaLayout) return;
  const tutorial = (name) => `[data-tutorial="${name}"]`;
  const queue = tutorial("customer-service-list");
  const card = 'li[data-sidebar="menu-item"][itemid]';
  const chat = "[data-customer-service-id]";
  const composer = tutorial("chat-input-field");
  const messages = "[data-message-list]";

  function cardBody(item) {
    return item.querySelector(':scope > button[data-sidebar="menu-button"] p.font-medium.truncate')
      ?.closest(".flex-1.flex-col");
  }

  function protocol(thread) {
    const native = thread?.dataset.protocol?.trim();
    if (native) return native;
    const information = thread?.querySelector(tutorial("chat-panel-information"));
    const label = [...(information?.querySelectorAll("p, span, label, dt") || [])].find((node) => {
      const text = node.textContent.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s*:\s*$/, "");
      return /^protocolo$/i.test(text);
    });
    const value = label?.control || label?.nextElementSibling;
    const input = value?.matches("input, textarea") ? value : value?.querySelector("input, textarea");
    return (input?.value ?? value?.textContent ?? "").trim();
  }

  globalThis.OpaLayout = { tutorial, queue, card, chat, composer, messages, cardBody, protocol };
})();
