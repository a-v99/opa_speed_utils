"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "..");
const source = (name) => fs.readFileSync(path.join(root, name), "utf8");
const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const context = vm.createContext({ console }); vm.runInContext(source("organization/core.js"), context);
const q = context.OpaQueue;
const task = (label, done = false, id = q.key(label).replace(/[^a-z\d:_-]+/g, "-")) => ({ id, label, done });
const ticket = (id, tasks = [], tags = [], extras = {}) => ({ id, tasks, tags, ...extras });
const taskKey = (id) => q.ticketPrefix + id;
function hook() {
  const listeners = new Set();
  return { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn), emit: (...args) => { for (const fn of [...listeners]) fn(...args); }, listeners };
}
function worker(initial = {}) {
  const values = clone(initial);
  const onChanged = hook(); const onMessage = hook(); const opened = [];
  const storage = {
    get: async (keys) => {
      if (keys == null) return clone(values);
      return Object.fromEntries((typeof keys === "string" ? [keys] : keys).filter((key) => key in values).map((key) => [key, clone(values[key])]));
    },
    set: async (patch) => {
      const changes = {};
      for (const [key, value] of Object.entries(patch)) { changes[key] = { oldValue: clone(values[key]), newValue: clone(value) }; values[key] = clone(value); }
      onChanged.emit(changes, "local");
    },
    remove: async (key) => { const oldValue = values[key]; delete values[key]; onChanged.emit({ [key]: { oldValue } }, "local"); },
  };
  const chrome = { runtime: { id: "queue-test", getURL: (name) => "chrome-extension://queue-test/" + name, onMessage },
    storage: { local: storage, onChanged }, tabs: { create: async (item) => { opened.push(item); return { id: 3 }; } } };
  let writes = Promise.resolve();
  const ctx = vm.createContext({ chrome, console, URL, crypto: webcrypto, core: { opaOrigin: "https://suporte.ixcsoft.com.br" },
    serial: (action) => { const next = writes.then(action); writes = next.catch(() => {}); return next; } });
  for (const name of ["pendencias/settings.js", "utils-background.js", "pendencias/background.js", "organization/core.js", "organization/background.js"]) vm.runInContext(source(name), ctx, { filename: name });
  function send(message, sender = { id: "queue-test", url: "chrome-extension://queue-test/options.html" }) {
    return new Promise((resolve, reject) => {
      let handled = false;
      for (const fn of onMessage.listeners) if (fn(message, sender, resolve) === true) handled = true;
      if (!handled) reject(new Error("Message not handled: " + message.type));
    });
  }
  return { values, storage, onChanged, send, opened };
}
const chat = (id, tag = "", other = "", order = 0) => `<div id="${id}_contextMenuContainer" style="order:${order}"><div class="chat" data-id="${id}"><div class="corpo"><div class="title">Cliente ${id}</div><div style="font-size: 0px">OPA-${id}</div><div class="tags"><span class="tag" id="tag-departamento-${id}">Fiscal</span>${tag ? `<span class="tag">${tag}</span>` : ""}</div>${other}</div></div></div>`;
const fixture = () => `<button data-id="meus_atendimentos" class="selected_filtro_user_status">Meus atendimentos</button><button data-id="meus_departamentos">Meus departamentos</button><div class="list"><div class="list_dados">${chat("three", "", "", 10)}${chat("two", "", "", 20)}${chat("one", "", "", 30)}${chat("waiting", "Aguardando cartão", "", 40)}${chat("empty", "", "", 50)}${chat("pin", "", '<i class="icone-atendimento-fixado"></i>', 60)}</div></div><div class="dialog_panel" data-id="one"><div class="observacao" data-atend-id="one"></div></div><div class="dialog_dados"><div class="corpo"></div></div>`;
function initial() { return { [taskKey("three")]: [task("Escalonar"), task("Abrir cartão"), task("Validar XML")],
  [taskKey("two")]: [task("Abrir extra setor"), task("Validar XML")], [taskKey("one")]: [task("Abrir extra setor")] }; }
function page(worker, html = fixture(), file) {
  const dom = new JSDOM(file ? source(file) : html, { url: file ? "chrome-extension://queue-test/" + file : "https://suporte.ixcsoft.com.br/atendente", runScripts: "outside-only", pretendToBeVisual: true });
  const win = dom.window;
  win.chrome = { storage: { local: worker.storage, onChanged: worker.onChanged }, runtime: { id: "queue-test", sendMessage: (message) => worker.send(message,
    file ? undefined : { id: "queue-test", url: win.location.href, tab: { id: 1 }, frameId: 0 }) } };
  win.crypto.randomUUID = webcrypto.randomUUID.bind(webcrypto);
  win.SpeedVideosView = { send: async (message) => { const response = await win.chrome.runtime.sendMessage(message); if (!response?.ok) throw new Error(response?.error || "Failed"); return response; } };
  const run = (name) => vm.runInContext(source(name), dom.getInternalVMContext(), { filename: name });
  run("organization/core.js");
  const settle = (milliseconds = 65) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  return { window: win, document: win.document, run, settle,
    close: () => { win.__opaSpeedQueue?.destroy(); win.__opaSpeedUtilsTodo?.destroy(); dom.window.close(); } };
}
function header(page, id) { return [...page.document.querySelectorAll(".opa-queue-group")].find((node) => node.dataset.groupId === id); }
function visibleOrder(page) {
  return [...page.document.querySelector(".list_dados").children].filter((node) => node.id && node.style.display !== "none")
    .sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((node) => node.querySelector(".chat").dataset.id);
}

test("new Opa ties the sidebar checklist, queue cards, and activity to the same ticket IDs", async () => {
  const at = Date.now() - 13 * 60 * 60 * 1000;
  const card = (id, index, tags = "") => `<div data-index="${index}" style="transform: translateY(${index * 120}px)">
    <li data-sidebar="menu-item" itemid="${id}" data-tag-names="${tags}">
      <button data-sidebar="menu-button" type="button"><div class="flex-1 flex-col">
        <div><p class="truncate font-medium">Atendimento de teste</p></div>
        <div class="flex-wrap"><span data-truncatable-hook>Etiqueta nativa</span></div>
      </div></button>
    </li>
  </div>`;
  const w = worker({ [taskKey("ticket-a")]: [task("Abrir extra setor", false, "preset:extra-setor")] });
  const p = page(w, `<section data-tutorial="customer-service-list">
    <div data-tutorial="customer-service-view-selector">Meus atendimentos</div>
    <div data-sidebar="content"><ul data-sidebar="menu" style="height: 240px">
      ${card("ticket-a", 0)}${card("ticket-b", 1, "Outra|Aguardando cartão")}
    </ul></div>
  </section>
  <section data-customer-service-id="ticket-a">
    <div data-message-list><div data-message-id="message-a" data-message-date="${new Date(at).toISOString()}"></div></div>
    <div role="tablist"><button>Detalhes</button><button data-tutorial="chat-panel-media-tab">Mídias</button></div>
    <div id="tab-content">
      <section data-tutorial="chat-panel-contact"><button>Painel do cliente</button></section>
      <section data-tutorial="chat-panel-information"><button>Informações</button></section>
    </div>
  </section>`);
  try {
    p.window.HTMLElement.prototype.getBoundingClientRect = function () { return { height: this.hasAttribute("data-index") ? 120 : 0 }; };
    const list = p.document.querySelector("ul");
    const first = list.firstElementChild;
    p.run("layout.js"); p.run("pendencias/settings.js"); p.run("pendencias/content.js"); p.run("organization/content.js");
    await p.settle(95);
    const checklist = p.document.getElementById("opa-todo-panel");
    assert.equal(checklist.previousElementSibling.dataset.tutorial, "chat-panel-contact");
    assert.equal(checklist.nextElementSibling.dataset.tutorial, "chat-panel-information");
    assert.ok(checklist.classList.contains("opa-todo-modern"));
    const heading = checklist.querySelector("summary");
    assert.equal(heading.lastElementChild.textContent, "Pendências");
    assert.equal(checklist.open, false);
    heading.click();
    assert.equal(checklist.open, true);
    heading.click();
    assert.equal(checklist.open, false);
    assert.match(checklist.querySelector(".opa-todo-task").textContent, /Abrir extra setor/);
    assert.equal(first.querySelector(".opa-todo-counter").textContent, "1");
    assert.ok(list.classList.contains("opa-queue-modern"));
    assert.ok(header(p, "count:1/item:abrir extra setor"));
    assert.ok(header(p, "count:0/item:aguardando cartao"));
    assert.match(first.querySelector(".opa-queue-alert").textContent, /Sem interação há 13h/);

    header(p, "count:1/item:abrir extra setor").click(); await p.settle();
    assert.equal(first.classList.contains("opa-queue-row-hidden"), false);
    list.style.height = "720px"; await p.settle();
    assert.equal(list.classList.contains("opa-queue-managed"), true);
    assert.ok(header(p, "count:1/item:abrir extra setor"));
    assert.equal(list.style.getPropertyValue("--opa-queue-reserved-height"), "720px");
    assert.equal(first.style.transform, "translateY(0px)");
    assert.equal(first.querySelector(".opa-todo-counter").textContent, "1");
    list.style.height = ""; await p.settle();
    assert.ok(header(p, "count:1/item:abrir extra setor"));
    list.style.height = "720px";

    checklist.querySelector(".opa-todo-task input").click(); await p.settle();
    assert.equal(w.values[taskKey("ticket-a")][0].done, true);
    assert.equal(first.querySelector(".opa-todo-counter"), null);
    p.document.querySelector("[data-customer-service-id]").dataset.customerServiceId = "ticket-b";
    await p.settle();
    assert.equal(checklist.querySelector(".opa-todo-task"), null);
    assert.equal(checklist.open, false);

    first.remove();
    list.querySelector('[data-index="1"]').remove();
    list.insertAdjacentHTML("beforeend", card("ticket-late", 3));
    await p.settle();
    assert.equal(header(p, "count:0").children[2].textContent, "1");
    assert.equal(header(p, "count:0/item:aguardando cartao"), undefined);
    assert.equal(list.style.getPropertyValue("--opa-queue-range-start"), "360px");
    assert.equal(list.style.getPropertyValue("--opa-queue-reserved-height"), "720px");
  } finally { p.close(); }
});

test("virtual queues expand to mount offscreen cards, group them, and restore native scrolling", async () => {
  const row = (index) => `<div data-index="${index}" style="transform: translateY(${index * 120}px)">
    <li data-sidebar="menu-item" itemid="ticket-${index}"><button data-sidebar="menu-button">Atendimento de teste</button></li>
  </div>`;
  const w = worker({ [taskKey("ticket-5")]: [task("Escalonar")], [q.settingsKey]: { subgroups: false, alerts: false } });
  const p = page(w, `<section data-tutorial="customer-service-list">
    <div data-tutorial="customer-service-view-selector">Meus atendimentos</div>
    <div data-sidebar="content"><div data-sidebar="group"><div data-sidebar="group-content"><div class="sidebar-scroll">
      <ul data-sidebar="menu" style="height:720px">${row(0)}${row(1)}</ul>
    </div></div></div></div>
  </section>`);
  try {
    const list = p.document.querySelector("ul");
    const native = list.parentElement;
    const viewport = native.parentElement;
    const scroll = viewport.parentElement;
    const view = p.document.querySelector('[data-tutorial="customer-service-view-selector"]');
    const virtualNodes = () => [...list.querySelectorAll(":scope > [data-index]")];
    p.window.HTMLElement.prototype.getBoundingClientRect = function () {
      if (this === list) {
        const visible = virtualNodes().filter((element) => !element.classList.contains("opa-queue-row-hidden"));
        const headers = list.querySelectorAll(".opa-queue-group:not([hidden])").length;
        return { height: list.classList.contains("opa-queue-modern") ? visible.length * 120 + headers * 38 : 720 };
      }
      return { height: this.hasAttribute("data-index") ? 120 : 0 };
    };
    native.scrollTop = 60;
    p.run("layout.js"); p.run("organization/content.js"); await p.settle();
    assert.equal(native.style.getPropertyValue("--opa-queue-native-height"), "720px");
    assert.ok(scroll.classList.contains("opa-queue-virtual-scroll"));
    assert.equal(scroll.scrollTop, 60);
    assert.equal(native.scrollTop, 0);
    assert.equal(header(p, "count:0").children[2].textContent, "2");
    assert.equal(list.style.getPropertyValue("--opa-queue-reserved-height"), "720px");

    list.insertAdjacentHTML("beforeend", row(2) + row(3) + row(4) + row(5));
    await p.settle();
    assert.equal(header(p, "count:1").children[2].textContent, "1");
    assert.equal(header(p, "count:0").children[2].textContent, "5");
    assert.equal(list.style.getPropertyValue("--opa-queue-reserved-height"), "");
    const last = virtualNodes().at(-1);
    assert.ok(Number(last.style.order) < Number(virtualNodes()[0].style.order));
    header(p, "count:0").click(); await p.settle();
    assert.equal(viewport.style.getPropertyValue("--opa-queue-content-height"), "196px");
    assert.equal(virtualNodes().filter((element) => element.classList.contains("opa-queue-row-hidden")).length, 5);

    scroll.scrollTop = 40;
    view.textContent = "Meus departamentos"; await p.settle();
    assert.equal(list.style.height, "720px");
    assert.equal(last.style.transform, "translateY(600px)");
    assert.ok(virtualNodes().every((element) => !element.style.order && !element.classList.contains("opa-queue-row-hidden")));
    assert.equal(native.scrollTop, 40);
    assert.equal(native.style.getPropertyValue("--opa-queue-native-height"), "");
    assert.equal(viewport.style.getPropertyValue("--opa-queue-content-height"), "");
    assert.equal(list.style.getPropertyValue("--opa-queue-range-start"), "");
    assert.equal(scroll.classList.contains("opa-queue-virtual-scroll"), false);
    assert.equal(header(p, "count:1"), undefined);
  } finally { p.close(); }
});

test("the native Opa unread dot reaches a collapsed subgroup and its parent and clears after reading", async () => {
  const card = (id, tag, extra = "") => `<li data-sidebar="menu-item" itemid="${id}" data-tag-names="${tag}">
    <button data-sidebar="menu-button">Atendimento de teste${extra}</button>
  </li>`;
  const badge = (total) => `<span class="rounded-full overflow-hidden h-4 w-4">
    <span class="relative flex rounded-full"><span class="relative h-4 w-4 rounded-full bg-orange-600"></span>${total ? `<span class="absolute text-xs text-white">${total}</span>` : ""}</span>
  </span>`;
  const w = worker({
    [q.settingsKey]: { items: ["Carteirizado - N2", "Outra etiqueta"], alerts: false },
    [q.collapsedKey]: ["count:0"],
  });
  const p = page(w, `<section data-tutorial="customer-service-list">
    <div data-tutorial="customer-service-view-selector">Meus atendimentos</div>
    <div data-sidebar="content"><ul data-sidebar="menu">
      ${card("first", "Carteirizado - N2")}${card("second", "Carteirizado - N2")}
      ${card("other", "Outra etiqueta", '<span class="rounded-full bg-orange-600">Etiqueta</span>')}
    </ul></div>
  </section>`);
  try {
    p.run("layout.js"); p.run("organization/content.js"); await p.settle();
    const parent = header(p, "count:0");
    const subgroup = header(p, "count:0/item:carteirizado - n2");
    const other = header(p, "count:0/item:outra etiqueta");
    const dot = (group) => group.querySelector(".opa-queue-group-unread");
    const first = p.document.querySelector('[itemid="first"] button');
    const second = p.document.querySelector('[itemid="second"] button');
    assert.equal(parent.getAttribute("aria-expanded"), "false");
    assert.equal(dot(parent).hidden, true);
    assert.equal(subgroup.hidden, true);

    first.insertAdjacentHTML("beforeend", badge(6));
    second.insertAdjacentHTML("beforeend", badge());
    await p.settle();
    assert.equal(dot(parent).hidden, false);
    assert.equal(dot(subgroup).hidden, false);
    assert.equal(dot(other).hidden, true);
    assert.equal(subgroup.children[2].textContent, "2");
    assert.equal(dot(subgroup).textContent, "");
    assert.equal(dot(subgroup).previousElementSibling.textContent, "Carteirizado - N2");
    assert.match(subgroup.getAttribute("aria-label"), /mensagens não lidas/);

    parent.click(); await p.settle();
    assert.equal(subgroup.hidden, false);
    assert.equal(subgroup.getAttribute("aria-expanded"), "false");
    assert.equal(first.closest("li").classList.contains("opa-queue-row-hidden"), true);
    first.lastElementChild.remove(); await p.settle();
    assert.equal(dot(subgroup).hidden, false);
    second.lastElementChild.remove(); await p.settle();
    assert.equal(dot(subgroup).hidden, true);
    assert.equal(dot(parent).hidden, true);
    assert.doesNotMatch(subgroup.getAttribute("aria-label"), /mensagens não lidas/);
  } finally { p.close(); }
});

test("collapsed Fixados follows unread state on the card and badges in its native row", async () => {
  const w = worker({ [q.settingsKey]: { alerts: false }, [q.collapsedKey]: ["pinned"] });
  const p = page(w, `<section data-tutorial="customer-service-list">
    <div data-tutorial="customer-service-view-selector">Meus atendimentos</div>
    <div data-sidebar="content"><ul data-sidebar="menu">
      <div data-index="0"><li data-sidebar="menu-item" itemid="pin-a">
        <button data-sidebar="menu-button"><i class="fa-regular fa-thumbtack"></i>Atendimento A</button>
      </li></div>
      <li data-sidebar="menu-item" itemid="pin-b" data-pinned="true">
        <button data-sidebar="menu-button">Atendimento B</button>
      </li>
    </ul></div>
  </section>`);
  try {
    p.run("layout.js"); p.run("organization/content.js"); await p.settle();
    const pinned = header(p, "pinned");
    const dot = pinned.querySelector(".opa-queue-group-unread");
    const first = p.document.querySelector('[itemid="pin-a"]');
    const second = p.document.querySelector('[itemid="pin-b"]');
    const row = first.parentElement;
    assert.equal(pinned.getAttribute("aria-expanded"), "false");
    assert.equal(row.classList.contains("opa-queue-row-hidden"), true);
    assert.equal(dot.hidden, true);

    second.dataset.unread = "true";
    await p.settle(); assert.equal(dot.hidden, false);
    second.dataset.unread = "false";
    await p.settle(); assert.equal(dot.hidden, true);

    first.dataset.unreadCount = "2";
    await p.settle(); assert.equal(dot.hidden, false);
    first.dataset.unreadCount = "0";
    await p.settle(); assert.equal(dot.hidden, true);

    row.insertAdjacentHTML("beforeend", '<span class="rounded-full overflow-hidden"><span class="rounded-full"><span class="rounded-full bg-orange-600"></span><span>2</span></span></span>');
    await p.settle(); assert.equal(dot.hidden, false);
    row.lastElementChild.remove();
    first.querySelector("button").insertAdjacentHTML("beforeend", '<span class="h-4 w-4 rounded-full bg-orange-600"></span>');
    await p.settle(); assert.equal(dot.hidden, false);
    first.querySelector(".bg-orange-600").remove();
    await p.settle(); assert.equal(dot.hidden, true);
    assert.equal(pinned.getAttribute("aria-expanded"), "false");
  } finally { p.close(); }
});

function pendingStatusFixture(events = "") {
  const card = (id, hidden = false) => `<li data-sidebar="menu-item" itemid="${id}"${hidden ? " hidden" : ""}>
    <button data-sidebar="menu-button"><div class="flex-1 flex-col">
      <div><p class="font-medium truncate">Atendimento de teste</p></div>
    </div></button>
  </li>`;
  return `<section data-tutorial="customer-service-list">
    <div data-tutorial="customer-service-view-selector">Meus atendimentos</div>
    <div data-sidebar="content"><ul data-sidebar="menu">${card("ticket-a")}${card("ticket-b")}${card("ticket-d", true)}</ul></div>
  </section>
  <section data-customer-service-id="ticket-a"><div data-message-list>${events}</div></section>`;
}
function pendingNotice(action, kind, at, id, sender = "system") {
  return `<div data-message-id="${id}" data-message-date="${new Date(at).toISOString()}" data-sender-type="${sender}">
    <div class="flex items-center gap-1 my-2 py-2 pr-[13px]">
      <div class="flex-1 h-px bg-gray-500" style="min-width:50px"></div>
      <p class="md:text-sm text-xs max-md:text-base flex-1 break-words text-center text-gray-800" style="min-width:200px">Atendente de teste ${action} ${kind}</p>
      <div class="flex flex-1 items-center gap-1" style="min-width:50px">
        <div class="flex-1 h-px bg-gray-500" style="min-width:1px"></div>
        <p class="md:text-sm text-xs max-md:text-sm whitespace-nowrap text-gray-800">12:24</p>
      </div>
    </div>
  </div>`;
}
test("native external and customer flags keep the signed-in agent's cards and popup in sync", async () => {
  const w = worker({
    [q.settingsKey]: { grouping: false, sort: false, alerts: false },
    [taskKey("ticket-a")]: [task("Revisar nota")],
    [taskKey("ticket-d")]: [task("Verificar retorno")],
    "opa-utils/queue/pending-status": { "ticket-a": { external: { marked: true, at: Date.now() } } },
    "opa-utils/external-agent": "agent-2",
  });
  const p = page(w, '<button data-tutorial="sidebar-user-menu" data-user-name="João da Silva"></button>' + pendingStatusFixture());
  const popup = page(w, undefined, "popup.html");
  const connect = hook();
  const popupMessages = hook();
  const tabMessages = hook();
  const disconnect = hook();
  const updated = hook();
  let requests = 0;
  let nextFetch;
  let copied;
  let latestSnapshot;
  popupMessages.addListener((state) => { latestSnapshot = state; });
  const now = Date.now();
  const at = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString();
  function post(data, origin = p.window.location.origin) {
    p.window.dispatchEvent(new p.window.MessageEvent("message", { data, origin, source: p.window }));
  }
  p.window.postMessage = (data) => post(data);
  p.window.chrome.runtime.onConnect = connect;
  p.window.fetch = () => nextFetch;
  p.window.Request = Request;
  p.window.WebSocket = class extends p.window.EventTarget {
    constructor(url) { super(); this.url = url; }
    deliver(data) { this.dispatchEvent(new p.window.MessageEvent("message", { data })); }
  };
  p.window.XMLHttpRequest = class extends p.window.EventTarget {
    open(method, url) { this.responseURL = new URL(url, p.window.location.href).href; }
    send() { requests++; }
    respond(data, status = 200, responseType = "json") {
      Object.assign(this, { response: data, responseText: JSON.stringify(data), status, responseType });
      this.dispatchEvent(new p.window.Event("load"));
    }
  };
  p.window.chrome.runtime.getURL = (value) => "chrome-extension://queue-test/" + value;
  popup.window.SpeedVideosView.copyText = async (text) => { copied = text; };
  popup.window.chrome.tabs = {
    query: async () => [{ id: 1, active: true }],
    onUpdated: updated,
    connect: (id, options) => {
      assert.equal(id, 1);
      assert.equal(options.frameId, 0);
      connect.emit({
        name: options.name,
        sender: { id: "queue-test", url: "chrome-extension://queue-test/popup.html" },
        onMessage: tabMessages,
        onDisconnect: disconnect,
        postMessage: (message) => popupMessages.emit(clone(message)),
      });
      return { onMessage: popupMessages, onDisconnect: disconnect, postMessage: (message) => tabMessages.emit(clone(message)) };
    },
  };
  const badge = (ticket) => p.document.querySelector(`[itemid="${ticket}"] .opa-queue-pending-status`);
  const list = (group) => popup.document.querySelector(`.external-group[data-status="${group}"]`);
  const title = (group) => list(group)?.textContent;
  const wait = () => p.settle(90);
  const socketPacket = (socket, items, event = "atualiza-atendimentos") =>
    socket.deliver("42/atendimentos,1" + JSON.stringify([event, { data: items }]));
  const ticketInfo = (suffix, data) => ({
    _id: "ticket-" + suffix, protocolo: "OPA-" + suffix, status: "A", updatedAt: at(5),
    id_atendente: { _id: "agent-1", nome: "Joao da Silva" },
    ...data,
  });
  const changeUrl = "https://opasuiteapi.ixcsoft.com.br/customer-service/ticket-a/set-waiting-for-customer";
  const queueUrl = "https://opasuiteapi.ixcsoft.com.br/customer-service/in-progress";
  const stateUrl = p.window.location.origin + "/services/customer-services-ui/customer-service-actions/state/";
  const externalUrl = stateUrl + "set-external-pendency";
  const customerUrl = stateUrl + "set-awaiting-for-customer";
  const ack = { success: true };
  const markBody = (field, value, ids = ["ticket-a"]) => JSON.stringify({ customerServicesIds: ids, [field]: value });
  function reply(url, data) {
    const response = new Response(JSON.stringify({ data }), { headers: { "content-type": "application/json" } });
    Object.defineProperty(response, "url", { value: url });
    return response;
  }
  async function changeWaiting(marked) {
    const data = { _id: "ticket-a", aguardandoCliente: marked, updatedAt: at(6) };
    const response = reply(changeUrl, data);
    nextFetch = Promise.resolve(response);
    const action = p.window.fetch(changeUrl, { method: "PATCH" });
    assert.equal(action, nextFetch);
    assert.deepEqual(await (await action).json(), { data });
    await wait();
  }

  try {
    p.run("externa/bridge.js"); p.run("externa/observe.js"); p.run("layout.js"); p.run("organization/content.js");
    p.run("pendencias/settings.js"); p.run("pendencias/content.js");
    // Older versions kept marks from the chat. Neither that cache nor the notice counts now.
    p.document.querySelector("[data-message-list]").innerHTML = pendingNotice("marked", "external pending", now - 10000, "legacy");
    await wait();
    assert.equal(badge("ticket-a"), null);
    popup.run("core.js"); popup.run("utils-popup.js"); popup.run("externa/popup.js");
    popup.document.getElementById("tab-external").click();
    await wait();
    assert.equal(popup.document.getElementById("app").hidden, true);
    assert.match(popup.document.getElementById("external-status").textContent, /Aguardando atendimentos/);
    const first = ticketInfo("a", { pendenciaExterna: false, aguardandoCliente: false,
      id_cliente: { nome: "Cliente A", acesso: "não usado" }, setor: { nome: "Fiscal" } });
    const second = ticketInfo("b", { pendenciaExterna: true, aguardandoCliente: false, id_cliente: { fantasia: "<img src=x> Cliente B" } });
    const waiting = ticketInfo("c", {});
    const other = ticketInfo("d", { pendenciaExterna: true, aguardandoCliente: false, id_atendente: { _id: "agent-2", nome: "João da Silva" } });
    const finished = ticketInfo("e", { pendenciaExterna: true, status: "F" });
    const socket = new p.window.WebSocket("wss://suporte.ixcsoft.com.br/socket.io/");
    const externalSocket = new p.window.WebSocket("wss://example.net/socket.io/");
    socketPacket(externalSocket, [first]);
    post({ source: "opa-speed-utils/external-pending", order: 1,
      items: [{ id: "ticket-a", protocol: "OPA-a", marked: true }] }, "https://example.net");
    await wait();
    assert.equal(badge("ticket-a"), null);
    assert.equal(p.window.OpaExternalPending.status("ticket-a", "external"), undefined);
    const queueView = p.document.querySelector('[data-tutorial="customer-service-view-selector"]');
    queueView.textContent = "Meus departamentos";
    socketPacket(socket, [first, second, waiting, other, finished]);
    await wait();
    assert.match(popup.document.getElementById("external-status").textContent, /Abra Meus atendimentos/);
    assert.equal(popup.document.getElementById("external-list").textContent, "");
    assert.equal(badge("ticket-b"), null);
    assert.equal(w.values["opa-todo/protocol/ticket-a"], undefined);
    queueView.textContent = "Meus atendimentos";
    await wait();
    assert.equal(requests, 0);
    assert.equal(w.values["opa-todo/protocol/ticket-a"], "OPA-a");
    assert.equal(w.values["opa-todo/protocol/ticket-d"], undefined);
    assert.equal(badge("ticket-a"), null);
    assert.equal(badge("ticket-b").textContent, "P✓");
    assert.equal(popup.document.querySelector("#external-summary select"), null);
    assert.deepEqual(Object.keys(latestSnapshot).sort(), ["identified", "items", "received"]);
    assert.match(title("unmarked"), /Cliente A.*OPA-a.*Fiscal/);
    assert.match(title("marked"), /<img src=x> Cliente B.*OPA-b/);
    assert.equal(list("marked").querySelector("img"), null);
    assert.match(title("unknown"), /OPA-c/);
    assert.doesNotMatch(popup.document.getElementById("external-list").textContent, /OPA-[de]|não usado/);
    tabMessages.emit({ type: "subscribe", agentId: "agent-2" });
    assert.doesNotMatch(popup.document.getElementById("external-list").textContent, /OPA-d/);
    const otherCard = p.document.querySelector('[itemid="ticket-d"]');
    otherCard.hidden = false;
    await wait();
    assert.equal(badge("ticket-d"), null);
    assert.equal(p.window.OpaExternalPending.status("ticket-d", "external"), undefined);
    otherCard.hidden = true;
    list("marked").querySelector("button").click();
    await wait();
    assert.equal(copied, "OPA-b");
    assert.match(popup.document.getElementById("external-copy").textContent, /OPA-b copiado/);

    // These actions return the same acknowledgement for marking and unmarking.
    const req = new p.window.XMLHttpRequest();
    const batch = ["ticket-a", "ticket-c"];
    req.open("POST", externalUrl);
    req.send(markBody("isExternalPendency", true, batch));
    assert.equal(badge("ticket-a"), null);
    req.respond(ack);
    await wait();
    assert.equal(badge("ticket-a").title, "Pendência externa marcada");
    assert.match(title("marked"), /OPA-a/);
    assert.match(title("marked"), /OPA-c/);

    const customerRequest = new Request(customerUrl, { method: "POST", body: markBody("isAwaitingForCustomer", true) });
    nextFetch = Promise.resolve(reply(customerUrl, ack));
    assert.equal(p.window.fetch(customerRequest), nextFetch);
    await wait();
    assert.equal(customerRequest.bodyUsed, false);
    assert.match(badge("ticket-a").title, /Pendência externa marcada · Aguardando resposta do cliente marcada/);
    assert.match(title("marked"), /OPA-a.*Pendência externa · Aguardando cliente/);

    req.open("POST", externalUrl);
    req.send(markBody("isExternalPendency", false, batch));
    req.respond(ack);
    await wait();
    assert.equal(badge("ticket-a").title, "Aguardando resposta do cliente marcada");
    assert.match(title("marked"), /OPA-a.*Aguardando cliente/);
    assert.match(title("unknown"), /OPA-c/);

    const unmarkCustomer = { method: "POST", body: markBody("isAwaitingForCustomer", false) };
    const beforeError = new Response(JSON.stringify({ success: false }), { headers: { "content-type": "application/json" } });
    nextFetch = Promise.resolve(beforeError);
    await p.window.fetch(customerUrl, unmarkCustomer);
    await wait();
    assert.equal(badge("ticket-a").textContent, "P✓");

    nextFetch = Promise.resolve(reply(customerUrl, ack));
    await p.window.fetch(customerUrl, unmarkCustomer);
    await wait();
    assert.equal(badge("ticket-a"), null);
    assert.match(title("unmarked"), /OPA-a/);
    assert.doesNotMatch(title("marked"), /OPA-a/);

    req.open("PATCH", "https://opasuiteapi.ixcsoft.com.br/customer-service/set-external-pendency");
    req.send();
    const marked = { _id: "ticket-a", pendenciaExterna: true, updatedAt: at(6) };
    req.respond({ data: marked }, 500);
    await wait();
    assert.equal(badge("ticket-a"), null);
    req.open("PATCH", "https://opasuiteapi.ixcsoft.com.br/customer-service/set-external-pendency");
    req.send();
    req.respond({ data: marked });
    socketPacket(socket, [{ ...first, updatedAt: at(7) }]);
    await wait();
    assert.equal(badge("ticket-a").textContent, "P✓");
    assert.match(title("marked"), /OPA-a/);
    assert.doesNotMatch(title("unmarked"), /OPA-a/);
    assert.equal(requests, 4);

    await changeWaiting(true);
    assert.match(badge("ticket-a").title, /Pendência externa marcada · Aguardando resposta do cliente marcada/);
    assert.match(title("marked"), /Pendência externa · Aguardando cliente/);

    socketPacket(socket, [{ _id: "ticket-a", pendenciaExterna: false, updatedAt: at(3) }]);
    socketPacket(socket, [second], "finalizar-atendimento");
    await wait();
    assert.equal(badge("ticket-a").textContent, "P✓");
    assert.equal(badge("ticket-a").title, "Aguardando resposta do cliente marcada");
    assert.equal(badge("ticket-b"), null);
    assert.match(title("marked"), /OPA-a.*Aguardando cliente/);
    assert.doesNotMatch(title("marked"), /OPA-b/);

    p.document.querySelector("[data-message-list]").insertAdjacentHTML("beforeend",
      pendingNotice("unchecked", "waiting for customer", Date.now(), "ignored"));
    await wait();
    assert.equal(badge("ticket-a").textContent, "P✓");

    let completeRead;
    nextFetch = new Promise((resolve) => { completeRead = resolve; });
    const lateRead = p.window.fetch(queueUrl);
    await changeWaiting(false);
    completeRead(reply(queueUrl, [{ ...first, aguardandoCliente: true, updatedAt: at(3) }]));
    await lateRead;
    await wait();
    assert.equal(badge("ticket-a"), null);
    assert.match(title("unmarked"), /OPA-a/);
    assert.doesNotMatch(title("marked"), /OPA-a/);

    socketPacket(socket, [{ ...first, id_atendente: other.id_atendente, pendenciaExterna: true, updatedAt: at(2) }]);
    await wait();
    assert.equal(badge("ticket-a"), null);
    assert.doesNotMatch(popup.document.getElementById("external-list").textContent, /OPA-a/);
    socketPacket(socket, [{ ...first, pendenciaExterna: true, updatedAt: at(2) }]);
    await wait();
    assert.equal(badge("ticket-a").textContent, "P✓");
    assert.match(title("marked"), /OPA-a/);

    const profile = p.document.querySelector('[data-tutorial="sidebar-user-menu"]');
    profile.removeAttribute("data-user-name");
    await wait();
    assert.equal(badge("ticket-a"), null);
    assert.equal(popup.document.getElementById("external-list").textContent, "");
    profile.dataset.userName = "João da Silva";
    await wait();
    assert.match(title("marked"), /OPA-a/);

    socketPacket(socket, [ticketInfo("a", { updatedAt: at(2) }), ticketInfo("c", { updatedAt: at(2) })], "encerrar-atendimentos");
    await wait();
    assert.equal(popup.document.getElementById("external-status").textContent, "0 atendimentos em aberto");
    disconnect.emit();
    assert.equal(popup.document.getElementById("external-list").textContent, "");
    updated.emit(1, { status: "complete" });
    await wait();
    assert.equal(popup.document.getElementById("external-status").textContent, "0 atendimentos em aberto");
    popup.document.getElementById("tab-videos").click();
    assert.equal(popup.document.getElementById("external-summary").hidden, true);
    assert.equal(popup.document.getElementById("app").hidden, false);
  } finally { p.close(); popup.close(); }
});
test("queue groups 3+, 2, 1 and zero; completed tasks are excluded and native waiting tags stay under zero", () => {
  const result = q.plan([ticket("a", [task("A"), task("B"), task("C"), task("D")]), ticket("b", [task("A"), task("B")]),
    ticket("c", [task("A"), task("Done", true)]), ticket("d", [], ["Aguardando cartão"])], {});
  assert.deepEqual(clone(result.groups.map((group) => group.id)), ["count:3", "count:2", "count:1", "count:0"]);
  assert.equal(result.groups[3].children[0].label, "Aguardando cartão");
  assert.equal(result.entries[2].count, 1);
  assert.equal(new Set(result.groups.flatMap((group) => [...group.direct, ...group.children.flatMap((child) => child.entries)].map((entry) => entry.id))).size, 4);
});
test("grouping filters use exact normalized names; only-empty selects none and count does not change", () => {
  const item = ticket("a", [task("Abrir extra setor")], ["AGUARDANDO CARTÃO"]);
  assert.equal(q.subgroup(item, q.settings({ priorities: ["aguardando cartao"] })), "AGUARDANDO CARTÃO");
  assert.equal(q.subgroup(item, q.settings({ filterMode: "ignore", items: ["aguardando cartao"], priorities: ["aguardando cartao"] })), "Abrir extra setor");
  assert.equal(q.subgroup(item, q.settings({ filterMode: "only", items: [] })), "");
  const result = q.plan([item], { filterMode: "only", items: ["aguardando cartao"] });
  assert.equal(result.groups[0].id, "count:1"); assert.equal(result.groups[0].children[0].label, "AGUARDANDO CARTÃO");
  assert.equal(q.subgroup(item, q.settings({ source: "tags" })), "AGUARDANDO CARTÃO");
  assert.equal(q.subgroup(item, q.settings({ source: "tasks" })), "Abrir extra setor");
});
test("queue preserves pinned order, supports reversed counts, suppresses empty groups and supports label-only grouping", () => {
  const data = [ticket("p", [], [], { pinned: true, order: 2 }), ticket("z"), ticket("a", [task("Escalonar")])];
  const planned = q.plan(data, { countOrder: "ascending", showEmpty: true });
  assert.deepEqual(clone(planned.groups.map((group) => group.id)), ["pinned", "count:0", "count:1"]);
  assert.equal(q.plan(data, { byCount: false }).groups[1].label, "Escalonar");
  assert.equal(q.plan(data, { keepPinned: false }).groups.some((group) => group.id === "pinned"), false);
});
test("one-off tasks remain direct entries after named subgroups, with no Others group", () => {
  const data = [ticket("quick", [task("Abrir extra setor", false, "preset:extra-setor")]), ticket("specific", [task("Validar com fulano")]), ticket("empty"), ticket("waiting", [], ["Aguardando cartão"])];
  const result = q.plan(data, {});
  const one = result.groups.find((group) => group.id === "count:1");
  assert.equal(one.entries.length, 2); assert.equal(one.children.length, 1); assert.equal(one.children[0].label, "Abrir extra setor");
  assert.deepEqual(clone(one.direct.map((entry) => entry.id)), ["specific"]);
  const zero = result.groups.find((group) => group.id === "count:0");
  assert.deepEqual(clone(zero.direct.map((entry) => entry.id)), ["empty"]); assert.equal(zero.children[0].label, "Aguardando cartão");
  assert.equal(result.groups.flatMap((group) => group.children).some((group) => group.label === "Outros"), false);
  assert.deepEqual(clone(q.plan(data, { byCount: false }).loose.map((entry) => entry.id)), ["specific", "empty"]);
});
test("custom quick presets and explicitly configured items can form subgroups", () => {
  const item = ticket("specific", [task("Chamar ouvidoria")]);
  assert.equal(q.plan([item], {}).groups[0].children.length, 0);
  assert.equal(q.plan([item], { filterMode: "ignore" }, {}, Date.now(), ["Chamar ouvidoria"]).groups[0].children[0].label, "Chamar ouvidoria");
  assert.equal(q.plan([item], { filterMode: "only", items: ["Chamar ouvidoria"] }).groups[0].children[0].label, "Chamar ouvidoria");
  assert.equal(q.plan([item], { filterMode: "ignore", priorities: ["Chamar ouvidoria"] }).groups[0].children[0].label, "Chamar ouvidoria");
});
test("inactivity uses mapped messages, ignores configured tasks or tags and does not invent unknown timestamps", () => {
  const now = Date.now(); const old = { lastMessageAt: now - 60 * 60000 };
  const config = q.settings({ inactivityMinutes: 60 });
  assert.equal(q.activityStatus(ticket("a"), old, config, now).kind, "inactive");
  assert.equal(q.activityStatus(ticket("a"), { lastMessageAt: now - 59 * 60000 }, config, now).kind, "none");
  assert.equal(q.activityStatus(ticket("a"), null, config, now).kind, "unmapped");
  assert.equal(q.activityStatus(ticket("a"), { ...old, uncertain: true }, config, now).kind, "unmapped");
  assert.equal(q.activityStatus(ticket("a", [task("Escalonar")]), old, q.settings({ ignoredAlerts: ["escalonar"] }), now).kind, "none");
  assert.equal(q.activityStatus(ticket("a", [], ["Aguardando cartão"]), old, q.settings({ ignoredAlerts: ["aguardando cartao"] }), now).kind, "none");
  assert.equal(q.parseTime("31/02/2026 12:00"), null); assert.equal(q.parseTime("06/11/2026 12:00"), new Date(2026, 10, 6, 12, 0).getTime());
  assert.equal(q.parseTime("12:40"), null); assert.equal(q.parseTime("OPA-2026"), null);
});
test("sorting respects unread messages, inactivity, priority and native ties independently of subgroup filters", () => {
  const now = Date.now();
  const data = [ticket("active", [], [], { order: 1 }), ticket("old", [], [], { order: 10 }),
    ticket("older", [], [], { order: 30 }), ticket("unread", [], [], { order: 20, unread: true })];
  const result = q.plan(data, { grouping: false, inactivityMinutes: 60, inactiveFirst: true }, { old: { lastMessageAt: now - 120 * 60000 }, older: { lastMessageAt: now - 180 * 60000 },
    unread: { lastMessageAt: now - 60000 }, active: { lastMessageAt: now - 60000 } }, now);
  assert.deepEqual(clone(result.flat.map((entry) => entry.id)), ["unread", "older", "old", "active"]);
  const priority = q.plan([ticket("normal", [task("Conferir XML")], [], { order: 1 }), ticket("urgent", [task("Escalonar")], [], { order: 2 })],
    { items: ["Escalonar", "Conferir XML"], subgroups: false, unreadFirst: false, inactiveFirst: false });
  assert.deepEqual(clone(priority.groups[0].entries.map((entry) => entry.id)), ["urgent", "normal"]);
});

test("queue settings and activity writes authenticate senders, reject invalid data and merge concurrent changes", async () => {
  const w = worker(initial());
  const opa = { id: "queue-test", url: "https://suporte.ixcsoft.com.br/atendente", tab: { id: 1 }, frameId: 0 };
  assert.equal((await w.send({ type: "OQ_SAVE", settings: { alerts: false } }, opa)).ok, false);
  assert.equal((await w.send({ type: "OQ_SAVE", settings: { inactivityMinutes: 0 } })).ok, false);
  await Promise.all([w.send({ type: "OQ_SAVE", settings: { grouping: false } }), w.send({ type: "OQ_SAVE", settings: { alerts: false } })]);
  const result = await w.send({ type: "OQ_STATE" }); assert.equal(result.settings.grouping, false); assert.equal(result.settings.alerts, false);
  const record = { id: "one", lastMessageAt: Date.now() - 1000, observedAt: Date.now(), unreadSignature: "read", uncertain: false };
  assert.equal((await w.send({ type: "OQ_ACTIVITY", records: [record] }, { ...opa, frameId: 1 })).ok, false);
  assert.equal((await w.send({ type: "OQ_ACTIVITY", records: [{ ...record, id: "__proto__" }] }, opa)).ok, false);
  assert.equal((await w.send({ type: "OQ_ACTIVITY", records: [{ ...record, id: undefined }] }, opa)).ok, false);
  assert.equal((await w.send({ type: "OQ_ACTIVITY", records: [record] }, opa)).ok, true);
  await w.send({ type: "OQ_ACTIVITY", records: [{ ...record, lastMessageAt: record.lastMessageAt - 500, observedAt: record.observedAt - 500 }] }, opa);
  assert.equal(w.values[q.activityKey].one.lastMessageAt, record.lastMessageAt);
  await w.send({ type: "OQ_OPEN" }, opa); assert.equal(w.opened[0].url, "chrome-extension://queue-test/options.html#fila");
});
test("cards group without moving native nodes or losing clicks; finishing a task moves it in two tabs", async () => {
  const w = worker(initial()); const a = page(w); const b = page(w);
  try {
    const native = a.document.getElementById("one_contextMenuContainer"); let clicks = 0; native.addEventListener("click", () => clicks++);
    a.run("pendencias/settings.js"); a.run("pendencias/content.js"); a.run("organization/content.js"); b.run("organization/content.js");
    await a.settle();
    assert.equal(header(a, "count:3").children[2].textContent, "1"); assert.equal(header(a, "count:0").children[2].textContent, "2");
    assert.ok(header(a, "count:0/item:aguardando cartao")); assert.equal(visibleOrder(a)[0], "pin");
    native.click(); assert.equal(clicks, 1); assert.equal(a.document.getElementById("one_contextMenuContainer"), native);
    assert.equal(a.document.querySelector('.chat[data-id="one"] .opa-todo-card-task').textContent, "Abrir extra setor");
    await w.send({ type: "opa-todo/change", ticketId: "one", action: "complete", taskId: task("Abrir extra setor").id, value: true }); await a.settle();
    for (const p of [a, b]) { assert.equal(header(p, "count:1"), undefined); assert.equal(header(p, "count:0").children[2].textContent, "3"); }
    assert.equal(a.document.querySelector('.chat[data-id="one"] .opa-todo-card-task'), null);
    assert.equal(w.values[taskKey("one")][0].done, true);
  } finally { a.close(); b.close(); }
});
test("collapsing a group persists, keeps unread indicators and leaves the original card attached", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle();
    header(p, "count:1/item:abrir extra setor").click(); await p.settle();
    header(p, "count:1").click(); await p.settle();
    const container = p.document.getElementById("one_contextMenuContainer");
    assert.equal(container.style.display, "none"); assert.equal(container.isConnected, true);
    const unread = p.document.createElement("span"); unread.className = "notifica piscar"; unread.textContent = "1"; container.querySelector(".chat").append(unread);
    await p.settle(); assert.equal(header(p, "count:1").querySelector(".opa-queue-group-unread").hidden, false);
    assert.ok(w.values[q.collapsedKey].includes("count:1"));
    const other = page(w); try { other.run("organization/content.js"); await other.settle(); assert.equal(other.document.getElementById("one_contextMenuContainer").style.display, "none"); } finally { other.close(); }
    header(p, "count:1").click(); await p.settle(); assert.equal(container.style.display, "");
  } finally { p.close(); }
});
test("switching filters and disabling the organizer restores native order and visibility", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle(); header(p, "count:1").click(); await p.settle();
    const filter = p.document.querySelector('[data-id="meus_atendimentos"]'); filter.classList.remove("selected_filtro_user_status"); await p.settle();
    assert.equal(p.document.querySelector(".opa-queue-group"), null);
    assert.equal(p.document.getElementById("one_contextMenuContainer").style.order, "30");
    assert.equal(p.document.getElementById("one_contextMenuContainer").style.display, "");
    filter.classList.add("selected_filtro_user_status"); await p.settle();
    assert.ok(header(p, "count:1"));
    await w.send({ type: "OQ_SAVE", settings: { grouping: false, sort: false, alerts: false } }); await p.settle();
    assert.equal(p.document.querySelector("[data-opa-queue-ui]"), null);
    assert.equal(p.document.getElementById("one_contextMenuContainer").style.order, "30");
  } finally { p.close(); }
});
test("named subgroups start closed while one-off tasks remain visible after them", async () => {
  const data = initial(); data[taskKey("empty")] = [task("Validar com fulano")];
  const w = worker(data); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle();
    const group = header(p, "count:1"); const subgroup = header(p, "count:1/item:abrir extra setor");
    assert.equal(group.children[2].textContent, "2"); assert.equal(subgroup.getAttribute("aria-expanded"), "false");
    const named = p.document.getElementById("one_contextMenuContainer"); const direct = p.document.getElementById("empty_contextMenuContainer");
    assert.equal(named.style.display, "none"); assert.equal(direct.style.display, ""); assert.ok(Number(direct.style.order) > Number(subgroup.style.order));
    assert.equal([...p.document.querySelectorAll(".opa-queue-group-label")].some((element) => element.textContent === "Outros"), false);
    subgroup.click(); await p.settle(); assert.equal(named.style.display, ""); assert.ok(w.values[q.expandedKey].includes("count:1/item:abrir extra setor"));
    const other = page(w); try { other.run("organization/content.js"); await other.settle(); assert.equal(header(other, "count:1/item:abrir extra setor").getAttribute("aria-expanded"), "true"); } finally { other.close(); }
    group.click(); await p.settle(); assert.equal(direct.style.display, "none");
    group.click(); await p.settle(); assert.equal(direct.style.display, "");
    assert.equal(p.document.querySelector(".opa-queue-toolbar"), null); assert.equal(p.document.querySelector(".opa-queue-configure"), null);
  } finally { p.close(); }
});

test("department clicks restore cards before native filtering and pause grouping despite stale selected classes", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle();
    const mine = p.document.querySelector('[data-id="meus_atendimentos"]'); const departments = p.document.querySelector('[data-id="meus_departamentos"]');
    let nativeSawRestored = false;
    departments.addEventListener("click", () => { nativeSawRestored = !p.document.querySelector(".opa-queue-group") && [...p.document.querySelectorAll('[id$="_contextMenuContainer"]')].every((element) => element.style.display === ""); });
    departments.click(); assert.equal(nativeSawRestored, true); await p.settle();
    assert.equal(p.document.querySelector(".opa-queue-group"), null);
    departments.setAttribute("aria-pressed", "true"); mine.setAttribute("aria-pressed", "false"); await p.settle();
    assert.equal(mine.classList.contains("selected_filtro_user_status"), true); assert.equal(p.document.querySelector(".opa-queue-group"), null);
    mine.addEventListener("click", () => { departments.setAttribute("aria-pressed", "false"); mine.setAttribute("aria-pressed", "true"); p.document.querySelector('.chat[data-id="one"]').style.display = "none"; });
    mine.click(); await p.settle(); assert.ok(header(p, "count:3")); assert.equal(header(p, "count:1"), undefined);
    assert.equal(p.document.querySelector('.chat[data-id="one"]').style.display, "none");
  } finally { p.close(); }
});

test("an initially selected department view never receives headers and ARIA changes can restore My tickets", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    const mine = p.document.querySelector('[data-id="meus_atendimentos"]'); const departments = p.document.querySelector('[data-id="meus_departamentos"]');
    departments.classList.add("selected_filtro_user_status"); p.run("organization/content.js"); await p.settle();
    assert.equal(p.document.querySelector("[data-opa-queue-ui]"), null);
    departments.setAttribute("aria-selected", "false"); mine.setAttribute("aria-selected", "true"); await p.settle(); assert.ok(header(p, "count:1"));
    departments.setAttribute("aria-selected", "true"); mine.setAttribute("aria-selected", "false"); await p.settle(); assert.equal(p.document.querySelector("[data-opa-queue-ui]"), null);
  } finally { p.close(); }
});

test("changing quick presets updates subgroups without changing the task count", async () => {
  const w = worker({ [taskKey("one")]: [task("Chamar ouvidoria")], [q.settingsKey]: { filterMode: "ignore" } }); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle(); assert.equal(header(p, "count:1").children[2].textContent, "1"); assert.equal(header(p, "count:1/item:chamar ouvidoria"), undefined);
    await w.storage.set({ "opa-todo/presets": [{ id: "ouvidoria", label: "Chamar ouvidoria" }] }); await p.settle();
    assert.ok(header(p, "count:1/item:chamar ouvidoria")); assert.equal(header(p, "count:1").children[2].textContent, "1");
    await w.storage.set({ "opa-todo/presets": [] }); await p.settle(); assert.equal(header(p, "count:1/item:chamar ouvidoria"), undefined); assert.equal(p.document.getElementById("one_contextMenuContainer").style.display, "");
  } finally { p.close(); }
});

test("native tags remain available when the checklist hides them, and arbitrary labels stay inert", async () => {
  const data = initial(); data[taskKey("one")] = [task('<img src=x onerror="alert(1)">')];
  data[q.settingsKey] = { filterMode: "only", items: ["Aguardando cartão"] };
  const w = worker(data); const p = page(w, fixture().replace('data-id="one"><div class="corpo">', 'data-id="one"><div class="corpo">').replace('Cliente one</div>', 'Cliente one</div><div class="tags" style="display:none"><span class="tag">Aguardando cartão</span></div>'));
  try {
    p.run("organization/content.js"); await p.settle();
    assert.ok(header(p, "count:1/item:aguardando cartao"));
    await w.send({ type: "OQ_SAVE", settings: { filterMode: "ignore", items: [], priorities: ['<img src=x onerror="alert(1)">'] } }); await p.settle();
    const label = [...p.document.querySelectorAll(".opa-queue-group-label")].find((element) => element.textContent.startsWith("<img"));
    assert.ok(label); assert.equal(label.querySelector("img"), null);
  } finally { p.close(); }
});
test("inactivity maps the newest loaded message and invalidates stale time when a new unread message appears", async () => {
  const w = worker({ ...initial(), [q.settingsKey]: { inactivityMinutes: 60 } }); const p = page(w);
  try {
    const body = p.document.querySelector(".dialog_dados .corpo");
    const old = new Date(Date.now() - 120 * 60000).toISOString();
    body.innerHTML = `<div data-time="${old}">Mensagem fictícia</div><div data-time="invalid">Ignorar</div>`;
    p.run("organization/content.js"); await p.settle();
    const card = p.document.querySelector('.chat[data-id="one"]'); assert.equal(card.classList.contains("opa-queue-inactive"), true);
    const unread = p.document.createElement("span"); unread.className = "notifica piscar"; unread.textContent = "2"; card.append(unread); await p.settle();
    assert.equal(card.classList.contains("opa-queue-inactive"), false); assert.equal(card.querySelector(".opa-queue-alert").textContent, "Abra para mapear o tempo");
    body.firstElementChild.setAttribute("data-time", new Date().toISOString()); await p.settle();
    assert.equal(card.classList.contains("opa-queue-inactive"), false); assert.equal(card.querySelector(".opa-queue-alert"), null);
    await p.settle(360); assert.ok(w.values[q.activityKey].one); assert.equal(w.values[q.activityKey].one.uncertain, false);
  } finally { p.close(); }
});
test("changing sidebar before the displayed protocol never maps another ticket's messages", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    const protocol = p.document.createElement("div"); protocol.className = "protocolo"; protocol.textContent = "Protocolo: OPA-two"; p.document.body.append(protocol);
    p.document.querySelector(".dialog_dados .corpo").innerHTML = `<div data-time="${new Date().toISOString()}"></div>`;
    p.run("organization/content.js"); await p.settle(400);
    assert.equal(w.values[q.activityKey], undefined);
    protocol.textContent = "Protocolo: OPA-one"; await p.settle(400);
    assert.ok(w.values[q.activityKey].one); assert.equal(w.values[q.activityKey].two, undefined);
  } finally { p.close(); }
});
test("switching ticket headings before old messages are removed never assigns old timestamps to the new ticket", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    const body = p.document.querySelector(".dialog_dados .corpo");
    body.innerHTML = `<div data-time="${new Date(Date.now() - 120 * 60000).toISOString()}"></div>`;
    p.run("organization/content.js"); await p.settle(400); assert.ok(w.values[q.activityKey].one);
    p.document.querySelector(".dialog_panel").setAttribute("data-id", "two"); p.document.querySelector(".observacao").setAttribute("data-atend-id", "two");
    const protocol = p.document.createElement("div"); protocol.className = "protocolo"; protocol.textContent = "Protocolo: OPA-two"; p.document.body.append(protocol);
    await p.settle(400); assert.equal(w.values[q.activityKey].two, undefined);
    body.innerHTML = `<div data-time="${new Date().toISOString()}"></div>`; await p.settle(400); assert.ok(w.values[q.activityKey].two);
  } finally { p.close(); }
});

test("native order updates, recycled cards and replaced lists retain the correct grouping and cleanup", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle();
    const container = p.document.getElementById("one_contextMenuContainer"); container.style.order = "77"; await p.settle();
    container.querySelector(".chat").setAttribute("data-id", "new-ticket"); await p.settle(); assert.equal(header(p, "count:1"), undefined);
    const oldList = p.document.querySelector(".list_dados"); const next = p.document.createElement("div"); next.className = "list_dados"; next.innerHTML = chat("replacement", "Aguardando cartão", "", 90); oldList.replaceWith(next);
    await p.settle(); assert.equal(container.style.order, "77"); assert.equal(header(p, "count:0").children[2].textContent, "1");
    p.run("organization/content.js"); await p.settle(); assert.equal(p.document.querySelectorAll('.opa-queue-group[data-group-id="count:0"]').length, 1);
    assert.equal(p.document.querySelector(".opa-queue-toolbar"), null);
    await w.send({ type: "OQ_SAVE", settings: { grouping: false, sort: false } }); await p.settle();
    next.firstElementChild.style.order = "111"; await p.settle();
    await w.send({ type: "OQ_SAVE", settings: { grouping: true, sort: true } }); await p.settle();
    p.window.__opaSpeedQueue.destroy(); assert.equal(p.document.querySelector("[data-opa-queue-ui]"), null); assert.equal(next.firstElementChild.style.order, "111");
  } finally { p.close(); }
});
test("detecting OpaAlert pauses this organizer; removing the conflicting extension markers resumes it", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    p.run("organization/content.js"); await p.settle();
    const conflict = p.document.createElement("div"); conflict.dataset.opalertGroup = ""; p.document.querySelector(".list_dados").append(conflict); await p.settle();
    assert.equal(p.document.querySelector(".opa-queue-group"), null); assert.equal(p.document.querySelector(".opa-queue-toolbar"), null);
    assert.equal(p.document.getElementById("one_contextMenuContainer").style.order, "30");
    conflict.remove(); await p.settle(); assert.ok(header(p, "count:1"));
  } finally { p.close(); }
});
test("own DOM updates settle instead of entering an observer loop", async () => {
  const w = worker(initial()); const p = page(w);
  try {
    let plans = 0; const plan = p.window.OpaQueue.plan; p.window.OpaQueue.plan = (...args) => { plans++; return plan(...args); };
    p.run("pendencias/settings.js"); p.run("pendencias/content.js"); p.run("organization/content.js"); await p.settle(180);
    const initialPlans = plans;
    const composer = p.document.createElement("div"); composer.id = "composer"; p.document.body.append(composer); composer.textContent = "Rascunho não relacionado";
    await p.settle(180); assert.equal(plans, initialPlans); assert.ok(plans <= 5, "Too many renders: " + plans);
  } finally { p.close(); }
});
test("options save custom names, filters, dragged/keyboard priorities, timeout and alert exceptions", async () => {
  const w = worker(initial()); const p = page(w, null, "options.html");
  try {
    p.run("organization/options.js"); await p.settle();
    p.document.getElementById("queue-label-3").value = "Resolver primeiro";
    p.document.getElementById("queue-filterMode").value = "only"; p.document.getElementById("queue-items").value = "Aguardando cartão\nAbrir extra setor";
    p.document.getElementById("queue-inactivityHours").value = "1"; p.document.getElementById("queue-inactivityMinutes").value = "30"; p.document.getElementById("queue-ignoredAlerts").value = "Aguardando cartão";
    p.document.getElementById("queue-priority-input").value = "Conferir XML"; p.document.getElementById("queue-add-priority").click();
    const last = p.document.querySelector("#queue-priority-list li:last-child"); last.querySelector("button").click();
    p.document.getElementById("queue-form").dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true })); await p.settle();
    const saved = w.values[q.settingsKey]; assert.equal(saved.labels[3], "Resolver primeiro"); assert.equal(saved.inactivityMinutes, 90);
    assert.deepEqual(saved.items, ["Aguardando cartão", "Abrir extra setor", "Conferir XML"]); assert.equal(saved.priorities[3], "Conferir XML"); assert.equal(saved.ignoredAlerts[0], "Aguardando cartão");
    assert.match(p.document.getElementById("queue-status").textContent, /Organização salva/);
  } finally { p.close(); }
});
test("new queue defaults and legacy standard values upgrade without repeatedly replacing explicit choices", async () => {
  const defaults = q.settings();
  assert.equal(defaults.labels[3], "3+ pendências"); assert.equal(defaults.filterMode, "only");
  assert.equal(defaults.inactiveFirst, false); assert.equal(defaults.inactivityMinutes, 720);
  const old = { ...clone(defaults), labels: ["Sem pendências", "1 pendência", "2 pendências", "3 ou mais pendências"], filterMode: "ignore", items: [], inactiveFirst: true, inactivityMinutes: 420 };
  delete old.defaultsVersion;
  const w = worker({ [q.settingsKey]: old });
  const upgraded = (await w.send({ type: "OQ_STATE" })).settings;
  assert.equal(upgraded.labels[3], "3+ pendências"); assert.equal(upgraded.filterMode, "only");
  assert.equal(upgraded.inactiveFirst, false); assert.equal(upgraded.inactivityMinutes, 720); assert.ok(upgraded.items.includes("Abrir extra setor"));
  const custom = q.storedSettings({ ...old, inactivityMinutes: 90, labels: ["Sem", "Uma", "Duas", "Urgentes"], items: ["Ignorar esta"] });
  assert.equal(custom.inactivityMinutes, 90); assert.equal(custom.labels[3], "Urgentes"); assert.equal(custom.filterMode, "ignore");
  await w.send({ type: "OQ_SAVE", settings: { inactivityMinutes: 420, inactiveFirst: true, filterMode: "ignore", items: [], labels: old.labels } });
  const explicit = (await w.send({ type: "OQ_STATE" })).settings;
  assert.equal(explicit.inactivityMinutes, 420); assert.equal(explicit.inactiveFirst, true); assert.equal(explicit.filterMode, "ignore");
  assert.equal(explicit.labels[3], "3 ou mais pendências"); assert.equal(w.values[q.settingsKey].defaultsVersion, defaults.defaultsVersion);
  const native = q.plan([ticket("active", [], [], { order: 1 }), ticket("inactive", [], [], { order: 2 })], {}, { inactive: { lastMessageAt: Date.now() - 13 * 3600000 } });
  assert.deepEqual(clone(native.flat.map((entry) => entry.id)), ["active", "inactive"]); assert.equal(native.entries[1].status.kind, "inactive");
});
test("saving priority items creates matching quick tags once and makes new priorities available to only-mode grouping", async () => {
  const w = worker({ "opa-todo/presets": [{ id: "keep-id", label: "Conferir XML" }] });
  const result = await w.send({ type: "OQ_SAVE", settings: { priorities: ["conferir xml", "Chamar ouvidoria"] } });
  assert.equal(result.ok, true); assert.equal(result.addedPresets, 1);
  assert.equal(w.values["opa-todo/presets"].length, 2); assert.equal(w.values["opa-todo/presets"][0].id, "keep-id");
  assert.ok(result.settings.items.includes("Chamar ouvidoria"));
  const planned = q.plan([ticket("one", [task("Chamar ouvidoria")])], result.settings);
  assert.equal(planned.groups[0].children[0].label, "Chamar ouvidoria");
  await w.send({ type: "OQ_SAVE", settings: { priorities: ["conferir xml", "Chamar ouvidoria"] } });
  assert.equal(w.values["opa-todo/presets"].length, 2);
  await w.send({ type: "OQ_SAVE", settings: { priorities: [] } }); assert.equal(w.values["opa-todo/presets"].length, 2);
  const fullList = worker({ [q.settingsKey]: clone(q.settings({ items: Array.from({ length: 200 }, (_, n) => n ? "Item " + n : "Já considerado") })), "opa-todo/presets": [{ id: "existing", label: "Já considerado" }] });
  assert.equal((await fullList.send({ type: "OQ_SAVE", settings: { priorities: ["Já considerado"] } })).ok, true);
  assert.equal(fullList.values[q.settingsKey].items.length, 200);
});
test("priority and quick-tag writes share serialization and exceeding the tag limit leaves settings untouched", async () => {
  const w = worker();
  await Promise.all([w.send({ type: "OQ_SAVE", settings: { priorities: ["Nova tag"] } }), w.send({ type: "opa-todo/change", action: "preset-add", value: "Nova tag" })]);
  assert.equal(w.values["opa-todo/presets"].filter((item) => item.label === "Nova tag").length, 1);
  const full = worker({ [q.settingsKey]: clone(q.settings()), "opa-todo/presets": Array.from({ length: 200 }, (_, n) => ({ id: "tag-" + n, label: "Tag " + n })) });
  const before = JSON.stringify(full.values);
  const rejected = await full.send({ type: "OQ_SAVE", settings: { priorities: ["Sem espaço"], inactivityMinutes: 60 } });
  assert.equal(rejected.ok, false); assert.match(rejected.error, /200 tags/); assert.equal(JSON.stringify(full.values), before);
});
test("hours and minutes load and save exactly, reject invalid combinations and reset to 12 hours", async () => {
  const w = worker({ [q.settingsKey]: { inactivityMinutes: 90 } }); const p = page(w, null, "options.html");
  try {
    p.run("organization/options.js"); await p.settle();
    const hours = p.document.getElementById("queue-inactivityHours"), minutes = p.document.getElementById("queue-inactivityMinutes");
    assert.equal(hours.value, "1"); assert.equal(minutes.value, "30");
    hours.value = "12"; minutes.value = "45";
    const submit = async () => { p.document.getElementById("queue-form").dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true })); await p.settle(); };
    await submit(); assert.equal(w.values[q.settingsKey].inactivityMinutes, 765);
    for (const [h, m] of [["0", "0"], ["12", "60"], ["-1", "5"], ["1.5", "0"], ["168", "1"], ["", "30"]]) {
      hours.value = h; minutes.value = m; await submit(); assert.equal(w.values[q.settingsKey].inactivityMinutes, 765, h + "h" + m);
      assert.equal(p.document.getElementById("queue-status").dataset.error, "true");
    }
    p.document.getElementById("queue-reset").click(); assert.equal(hours.value, "12"); assert.equal(minutes.value, "0");
    assert.equal(p.document.getElementById("queue-inactiveFirst").checked, false); assert.equal(p.document.getElementById("queue-filterMode").value, "only");
    await submit(); assert.equal(w.values[q.settingsKey].inactivityMinutes, 720);
  } finally { p.close(); }
});
test("a new saved priority appears in the checklist and groups its task in both Opa tabs", async () => {
  const w = worker(); const a = page(w), b = page(w);
  try {
    for (const p of [a, b]) { p.run("pendencias/settings.js"); p.run("pendencias/content.js"); p.run("organization/content.js"); }
    await a.settle();
    const result = await w.send({ type: "OQ_SAVE", settings: { priorities: ["Chamar ouvidoria"] } }); assert.equal(result.ok, true); await a.settle();
    const button = [...a.document.querySelectorAll(".opa-todo-suggestion")].find((item) => item.textContent.includes("Chamar ouvidoria")); assert.ok(button); button.click(); await a.settle();
    const record = w.values[taskKey("one")][0]; assert.equal(record.label, "Chamar ouvidoria"); assert.ok(record.id.startsWith("preset:"));
    for (const p of [a, b]) { assert.ok(header(p, "count:1/item:chamar ouvidoria")); assert.equal(p.document.querySelector('.chat[data-id="one"] .opa-todo-card-task').textContent, "Chamar ouvidoria"); }
  } finally { a.close(); b.close(); }
});
test("popup switches between all three tools and quick toggles preserve advanced settings", async () => {
  const w = worker({ ...initial(), [q.settingsKey]: { priorities: ["Conferir XML"], inactivityMinutes: 90 } }); const p = page(w, null, "popup.html");
  try {
    p.run("utils-popup.js"); p.run("organization/popup.js"); p.document.getElementById("tab-queue").click(); await p.settle();
    assert.equal(p.document.getElementById("queue-summary").hidden, false); assert.equal(p.document.getElementById("app").hidden, true);
    assert.match(p.document.getElementById("queue-quick-status").textContent, /1h 30min/);
    const toggle = p.document.getElementById("queue-quick-grouping"); toggle.checked = false; toggle.dispatchEvent(new p.window.Event("change")); await p.settle();
    assert.equal(w.values[q.settingsKey].grouping, false); assert.deepEqual(w.values[q.settingsKey].priorities, ["Conferir XML"]);
    p.document.getElementById("tab-todos").click(); await p.settle(); assert.equal(p.document.getElementById("queue-summary").hidden, true);
    p.document.getElementById("tab-videos").click(); assert.equal(p.document.getElementById("app").hidden, false);
    p.document.getElementById("tab-queue").click(); await p.settle(); p.document.getElementById("queue-open-options").click(); await p.settle(); assert.equal(w.opened.length, 1);
  } finally { p.close(); }
});
