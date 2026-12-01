"use strict";
(() => {
  const origin = "https://suporte.ixcsoft.com.br";
  if (location.origin !== origin || window.top !== window || window.__opaUtilsExternalObserver) return;
  window.__opaUtilsExternalObserver = true;

  const source = "opa-speed-utils/external-pending";
  const frame = /^42(?:\/[^,]*,)?\d*(\[[\s\S]*\])$/;
  const limit = 1500;
  const maxTextSize = 4000000;
  const customerFields = ["aguardandoCliente", "waitingForCustomer"];
  const serverFields = ["pendenciaExterna", ...customerFields];
  const statePath = "/services/customer-services-ui/customer-service-actions/state/";
  const markingActions = new Map([
    [statePath + "set-external-pendency", { input: "isExternalPendency", field: "marked" }],
    [statePath + "set-awaiting-for-customer", { input: "isAwaitingForCustomer", field: "waiting" }],
  ]);
  let sequence = 0;
  const validId = (value) => typeof value === "string" && /^[a-z\d_-]{1,128}$/i.test(value);
  const label = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";

  function opaUrl(value, protocol) {
    try {
      const url = new URL(value, location.href);
      if (url.protocol === protocol && /(?:^|\.)ixcsoft\.com\.br$/.test(url.hostname)) return url;
    } catch {}
    return null;
  }

  function publish(payload, { finished = false, order = ++sequence, change = false } = {}, patch) {
    const items = [];
    let visited = 0;
    function visit(value, depth) {
      if (!value || typeof value !== "object" || depth > 6 || ++visited > 12000 || items.length >= limit) return;
      const protocol = label(value.protocolo, 128);
      const marked = value.pendenciaExterna;
      const waiting = customerFields.map((field) => value[field]).find((flag) => typeof flag === "boolean");
      if (validId(value._id) && (protocol || typeof marked === "boolean" || typeof waiting === "boolean")) {
        const item = { id: value._id };
        if (protocol) item.protocol = protocol;
        const updated = value.updatedAt || value.update;
        const at = typeof updated === "string" ? Date.parse(updated) : NaN;
        if (Number.isFinite(at) && at > 0 && at <= Date.now() + 60000) item.at = at;
        if (finished || value.status === "F") {
          items.push({ id: item.id, closed: true, at: item.at });
          return;
        }
        if (typeof value.status === "string" && value.status) item.closed = false;
        if (typeof marked === "boolean") item.marked = marked;
        if (typeof waiting === "boolean") item.waiting = waiting;
        if (Object.hasOwn(value, "id_atendente")) {
          const agent = value.id_atendente;
          const agentId = agent && typeof agent === "object" ? agent._id : agent;
          if (validId(agentId)) {
            item.agentId = agentId;
            const name = label(agent?.nome, 160);
            if (name) item.agentName = name;
          } else if (agent == null || agent === "" || agentId === "") item.agentId = null;
        }
        const client = label(value.id_cliente?.fantasia || value.id_cliente?.nome, 160);
        const sector = label(value.setor?.nome, 120);
        if (client) item.client = client;
        if (sector) item.sector = sector;
        items.push(item);
        return;
      }
      for (const child of Object.values(value)) {
        if (visited >= 12000 || items.length >= limit) break;
        visit(child, depth + 1);
      }
    }
    visit(payload, 0);
    if (patch) {
      const { ids, field, value } = patch;
      const reported = new Set(items.filter((item) => item.closed || typeof item[field] === "boolean").map((item) => item.id));
      for (const id of ids) {
        if (items.length >= limit) break;
        if (!reported.has(id)) items.push({ id, [field]: value });
      }
    }
    if (items.length) window.postMessage({ source, items, order, change }, origin);
  }

  function receiveSocket(event) {
    const data = event.data;
    if (typeof data !== "string" || data.length > maxTextSize || !data.startsWith("42")
      || (!data.includes('"protocolo"') && !serverFields.some((field) => data.includes('"' + field + '"')))) return;
    const match = frame.exec(data);
    if (!match) return;
    try {
      const [name, ...payload] = JSON.parse(match[1]);
      if (typeof name === "string") publish(payload, { finished: /encerrar|finaliz/i.test(name) });
    } catch {}
  }

  if (typeof window.WebSocket === "function") {
    window.WebSocket = new Proxy(window.WebSocket, {
      construct(target, args, newTarget) {
        const socket = Reflect.construct(target, args, newTarget);
        if (opaUrl(socket.url, "wss:")) socket.addEventListener("message", receiveSocket);
        return socket;
      },
    });
  }

  function relevantRequest(value) {
    const path = opaUrl(value, "https:")?.pathname || "";
    return markingActions.has(path) || /(?:^|\/)(?:customer-service|set-external-pendency|set-waiting-(?:for-)?customer)(?:\/|$)/.test(path);
  }

  function requestInfo(value, method) {
    const url = opaUrl(value, "https:");
    const path = url?.pathname || "";
    const post = /^POST$/i.test(method || "");
    const action = post && url?.origin === origin ? markingActions.get(path) : undefined;
    const setter = /(?:^|\/)set-(?:external-pendency|waiting-(?:for-)?customer)(?:\/|$)/.test(path);
    const change = /^(?:PUT|PATCH)$/i.test(method || "") || (post && (Boolean(action) || setter));
    return { order: ++sequence, change, action };
  }

  function readJson(body) {
    if (typeof body === "string" && body.length <= maxTextSize) {
      try { return JSON.parse(body); } catch {}
    }
  }

  function readMarking(body, action) {
    const data = readJson(body);
    const value = data?.[action.input];
    if (typeof value !== "boolean" || !Array.isArray(data.customerServicesIds)) return;
    const ids = [...new Set(data.customerServicesIds.slice(0, limit).filter(validId))];
    if (ids.length) return { ids, field: action.field, value };
  }

  function fetchMarking(input, body, action) {
    if (typeof body === "string") return readMarking(body, action);
    if (body == null && typeof window.Request === "function" && input instanceof window.Request) {
      try { return input.clone().text().then((text) => readMarking(text, action), () => undefined); }
      catch {}
    }
  }

  function publishResponse(payload, request, status, patch) {
    if (request.action && (payload?.success === false || payload?.error)) return;
    const confirmed = status === 204 || (status === 200 && payload && typeof payload === "object");
    // An acknowledgement can omit the changed fields. Prefer any states reported by the server.
    publish(payload, request, confirmed ? patch : undefined);
  }

  if (typeof window.fetch === "function") {
    window.fetch = new Proxy(window.fetch, {
      apply(target, context, args) {
        const [input, options] = args;
        const url = typeof input === "string" || input instanceof URL ? input : input?.url;
        if ((typeof url !== "string" && !(url instanceof URL)) || !relevantRequest(url)) {
          return Reflect.apply(target, context, args);
        }
        const request = requestInfo(url, options?.method || input?.method || "GET");
        const patch = request.action ? fetchMarking(input, options?.body, request.action) : undefined;
        const result = Reflect.apply(target, context, args);
        // Read a copy and return the original promise and response to the Opa.
        void result.then(async (response) => {
          if (!response.ok || !relevantRequest(response.url || url)) return;
          const type = response.headers.get("content-type");
          if (type && !type.includes("json") && !type.startsWith("text/plain")) return;
          if (Number(response.headers.get("content-length")) > maxTextSize) return;
          const payload = readJson(await response.clone().text());
          publishResponse(payload, request, response.status, await patch);
        }).catch(() => {});
        return result;
      },
    });
  }

  if (typeof XMLHttpRequest === "function") {
    const requests = new WeakMap();
    XMLHttpRequest.prototype.open = new Proxy(XMLHttpRequest.prototype.open, {
      apply(target, request, args) {
        const result = Reflect.apply(target, request, args);
        const previous = requests.get(request);
        if (previous) {
          request.removeEventListener("load", previous.receive);
          requests.delete(request);
        }
        if (!relevantRequest(args[1])) return result;
        const info = requestInfo(args[1], args[0]);
        const entry = { info, patch: undefined, receive };
        function receive() {
          requests.delete(request);
          if (request.status < 200 || request.status >= 300 || !relevantRequest(request.responseURL)) return;
          try {
            if (request.responseType === "json") publishResponse(request.response, info, request.status, entry.patch);
            else if (request.responseType === "" || request.responseType === "text") {
              publishResponse(readJson(request.responseText), info, request.status, entry.patch);
            }
          } catch {}
        }
        requests.set(request, entry);
        request.addEventListener("load", entry.receive, { once: true });
        return result;
      },
    });
    XMLHttpRequest.prototype.send = new Proxy(XMLHttpRequest.prototype.send, {
      apply(target, request, args) {
        const entry = requests.get(request);
        if (entry?.info.action) entry.patch = readMarking(args[0], entry.info.action);
        return Reflect.apply(target, request, args);
      },
    });
  }
})();
