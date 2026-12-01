"use strict";
(() => {
  const tab = document.getElementById("tab-external");
  const panel = document.getElementById("external-summary");
  const status = document.getElementById("external-status");
  const list = document.getElementById("external-list");
  const feedback = document.getElementById("external-copy");
  let port;
  let connectedTabId;
  let connecting = false;

  function clear(message) {
    status.textContent = message;
    list.replaceChildren();
    feedback.textContent = "";
  }

  function renderTicket(item) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "external-ticket";
    button.title = "Copiar protocolo " + item.protocol;
    const details = document.createElement("span");
    if (item.client) {
      const client = document.createElement("span");
      client.className = "external-client";
      client.textContent = item.client;
      details.append(client);
    }
    const protocol = document.createElement("span");
    protocol.className = "external-protocol";
    protocol.textContent = [item.protocol, item.sector].filter(Boolean).join(" · ");
    details.append(protocol);
    const labels = [];
    if (item.external === true) labels.push("Pendência externa");
    if (item.customer === true) labels.push("Aguardando cliente");
    if (labels.length) {
      const reason = document.createElement("span");
      reason.className = "external-reason";
      reason.textContent = labels.join(" · ");
      details.append(reason);
    }
    const copy = document.createElement("span");
    copy.className = "external-copy-label";
    copy.textContent = "Copiar";
    button.append(details, copy);
    button.addEventListener("click", async () => {
      try {
        await SpeedVideosView.copyText(item.protocol);
        if (!button.isConnected) return;
        copy.textContent = "Copiado";
        feedback.textContent = item.protocol + " copiado.";
      } catch {
        feedback.textContent = "Não foi possível copiar o protocolo.";
      }
    });
    return button;
  }

  function renderGroup(title, key, items) {
    const group = document.createElement("section");
    group.className = "external-group";
    group.dataset.status = key;
    const heading = document.createElement("h3");
    heading.textContent = title;
    const count = document.createElement("span");
    count.textContent = String(items.length);
    heading.append(count);
    group.append(heading, ...items.map(renderTicket));
    return group;
  }

  function render(state) {
    const { received, identified, items } = state;
    if (!received) {
      clear("Aguardando atendimentos. Abra ou recarregue a fila no Opa!.");
      return;
    }
    if (!identified) {
      clear("Abra Meus atendimentos no Opa! para confirmar sua fila.");
      return;
    }
    list.replaceChildren();
    feedback.textContent = "";
    status.textContent = items.length === 1 ? "1 atendimento em aberto" : items.length + " atendimentos em aberto";
    const pending = items.filter((item) => item.marked === false);
    const marked = items.filter((item) => item.marked === true);
    const unknown = items.filter((item) => typeof item.marked !== "boolean");
    list.append(renderGroup("Sem marcação", "unmarked", pending), renderGroup("Marcados", "marked", marked));
    if (unknown.length) list.append(renderGroup("A confirmar", "unknown", unknown));
  }

  async function connect() {
    if (port || connecting) return;
    connecting = true;
    clear("Buscando atendimentos…");
    try {
      const [tabs, [active]] = await Promise.all([
        chrome.tabs.query({ url: SpeedVideosCore.opaPattern }),
        chrome.tabs.query({ active: true, currentWindow: true }),
      ]);
      const opa = tabs.find((item) => item.id === active?.id) || tabs.find((item) => item.active) || tabs[0];
      if (!opa) {
        clear("Abra o Opa! e carregue a fila para ver seus atendimentos.");
        return;
      }
      connectedTabId = opa.id;
      const connection = chrome.tabs.connect(opa.id, { name: "opa-external-pending", frameId: 0 });
      port = connection;
      connection.onMessage.addListener((state) => {
        if (port === connection) render(state);
      });
      connection.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (port !== connection) return;
        port = undefined;
        clear("Abra ou recarregue a aba do Opa! para atualizar a lista.");
      });
      connection.postMessage({ type: "subscribe" });
    } catch {
      port = undefined;
      clear("Não foi possível carregar os atendimentos. Reabra a aba Pendência externa.");
    } finally {
      connecting = false;
    }
  }

  tab.addEventListener("click", () => void connect());
  chrome.tabs.onUpdated?.addListener((id, change) => {
    if (!panel.hidden && !port && id === connectedTabId && change.status === "complete") void connect();
  });
})();
