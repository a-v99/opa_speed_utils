"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { JSDOM } = require("jsdom");

const script = fs.readFileSync(path.join(__dirname, "../atendimento/content.js"), "utf8");
const layout = fs.readFileSync(path.join(__dirname, "../layout.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "../atendimento/content.css"), "utf8");
const sidebar = `<div class="dialog_panel" data-id="atendimento-a">
  <div class="motivos" id="dialogPanelMotivos">
    <div class="motivo"></div>
    <div id="rootFormMotivos">
      <form name="form_motivos" role="presentation">
        <label id="label-select_motivos">Informar motivo do atendimento</label>
        <select id="select_motivos" name="select_motivos" class="select2-hidden-accessible" aria-hidden="true">
          <option value="">Selecione...</option>
          <option value="1">Dúvida</option>
        </select>
        <span class="select2-container"><span id="motivo-visivel" class="select2-selection" role="combobox">Selecione...</span></span>
      </form>
    </div>
  </div>
  <div class="tags">
    <form name="form_aguardando_cliente" role="presentation">
      <div class="form-checkbox"><input type="checkbox" id="aguardandoCliente" name="aguardandoCliente"><label>Aguardando resposta do cliente</label></div>
      <div class="form-checkbox"><input type="checkbox" id="pendenciaExterna" name="pendenciaExterna"><label>Pendência externa</label></div>
      <div class="form-checkbox"><input type="checkbox" name="outraOpcao"><label>Outra opção</label></div>
    </form>
  </div>
</div>`;

function mount(t, markup = sidebar) {
  const dom = new JSDOM(markup, { runScripts: "outside-only", pretendToBeVisual: true });
  t.after(() => dom.window.close());
  const { window } = dom;
  const frames = [];
  let poll;
  window.setInterval = (callback) => { poll = callback; };
  window.requestAnimationFrame = (callback) => frames.push(callback);
  window.HTMLElement.prototype.getClientRects = function () {
    return this.isConnected && !this.closest("[hidden]") ? [{}] : [];
  };
  const { document } = window;
  const originalElements = [...document.body.querySelectorAll("*")];
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  const selector = (property) => [...style.sheet.cssRules].find((rule) => rule.style.getPropertyValue(property)).selectorText;
  const borders = selector("border-color");
  const highlights = (root = document) => Array.from(root.querySelectorAll(borders), (node) => node.id);
  window.eval(layout); window.eval(script);
  const flushChange = () => frames.splice(0).forEach((refresh) => refresh());
  return { window, document, originalElements, highlights, poll, flushChange };
}

test("atendimento highlights the existing reason border without warning about unchecked external status", (t) => {
  const { document, originalElements, highlights, poll, flushChange } = mount(t);
  const reason = document.getElementById("select_motivos");
  const waiting = document.getElementById("aguardandoCliente");
  const external = document.getElementById("pendenciaExterna");
  assert.deepEqual(highlights(), ["motivo-visivel"]);
  assert.deepEqual([...document.body.querySelectorAll("*")], originalElements);
  assert.equal(document.querySelector(".opa-atendimento-sem-status"), null);

  waiting.click();
  flushChange();
  assert.deepEqual(highlights(), ["motivo-visivel"]);
  reason.nextElementSibling.remove();
  reason.classList.remove("select2-hidden-accessible");
  poll();
  assert.deepEqual(highlights(), ["select_motivos"]);
  reason.value = "1";
  poll();
  assert.deepEqual(highlights(), []);
  external.checked = true;
  waiting.click();
  flushChange();
  assert.deepEqual(highlights(), []);
  external.checked = false;
  poll();
  assert.equal(external.checked, false);
  assert.equal(document.querySelector(".opa-atendimento-sem-status"), null);
  assert.deepEqual(highlights(), []);
});

test("a linked reason counts after the native reason picker resets", (t) => {
  const { document, highlights, poll } = mount(t);
  const linked = document.querySelector("#dialogPanelMotivos > .motivo");
  linked.textContent = "Dúvida";
  poll();
  assert.deepEqual(highlights(), []);
  linked.replaceChildren();
  poll();
  assert.deepEqual(highlights(), ["motivo-visivel"]);
});

test("atendimento highlights follow the active sidebar and require native controls", (t) => {
  const { document, highlights, poll } = mount(t, "");
  assert.deepEqual(highlights(), []);
  document.body.innerHTML = sidebar;
  poll();
  poll();
  assert.deepEqual(highlights(), ["motivo-visivel"]);
  const previousPanel = document.querySelector(".dialog_panel");
  previousPanel.hidden = true;
  document.body.insertAdjacentHTML("beforeend", sidebar.replace("atendimento-a", "atendimento-b"));
  const currentPanel = document.querySelector('.dialog_panel[data-id="atendimento-b"]');
  currentPanel.querySelector("#pendenciaExterna").checked = true;
  poll();
  assert.deepEqual(highlights(previousPanel), []);
  assert.deepEqual(highlights(), ["motivo-visivel"]);

  currentPanel.querySelector("#select_motivos").replaceChildren();
  currentPanel.querySelector("#pendenciaExterna").remove();
  poll();
  assert.deepEqual(highlights(), []);
  currentPanel.remove();
  poll();
  assert.deepEqual(highlights(), []);
});

const headerFixture = `<section data-customer-service-id="ticket-a" data-protocol="OPA20264152431">
  <div data-tutorial="chat-header"><div class="flex w-full min-w-0 items-center justify-between gap-2">
    <span>Contato de teste</span><div><button id="search" data-tutorial="chat-header-search-messages">Buscar</button><button id="finish">Encerrar</button></div>
  </div></div>
  <section data-tutorial="chat-panel-information"><div><p>Protocolo</p><button>OPA20264152431</button></div></section>
  <section data-tutorial="chat-panel-erp"><button>IXC Sistema</button><div id="erp-fields">
    <div><p>URL</p><a href="https://central.example.com/central_assinante">https://central.example.com/central_assinante</a></div>
    <div><label for="external">IP externo</label><input id="external" value="203.0.113.42"></div>
  </div></section>
</section>`;

test("header copies only the protocol from the current ticket", async (t) => {
  const { window, document, poll } = mount(t, headerFixture);
  const copied = [];
  Object.defineProperty(window.navigator, "clipboard", { value: { writeText: async value => { copied.push(value); } } });
  const protocol = document.querySelector('[data-kind="protocol"]');
  const finish = document.getElementById("finish");
  let nativeClicks = 0;
  finish.addEventListener("click", () => { nativeClicks++; });
  assert.equal(protocol.lastElementChild.textContent, "OPA20264152431");
  assert.equal(document.querySelector('[data-kind="ip"]'), null);
  assert.equal(document.querySelectorAll(".opa-atendimento-header-copy button").length, 1);
  protocol.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copied, ["OPA20264152431"]);
  assert.equal(protocol.dataset.copyState, "copied");
  finish.click(); assert.equal(nativeClicks, 1);
  assert.equal(document.getElementById("finish"), finish);
  delete document.querySelector("[data-customer-service-id]").dataset.protocol;
  poll();
  assert.equal(protocol.lastElementChild.textContent, "OPA20264152431");
  document.querySelector('[data-tutorial="chat-panel-information"] > div').innerHTML = '<p>Departamento</p><button>SUP - Suporte Fiscal - IXC Provedor</button>';
  poll();
  assert.equal(protocol.disabled, true);
  assert.equal(protocol.lastElementChild.textContent, "");
});

test("header protocol follows ticket switches and replaced headers", async (t) => {
  const { window, document, poll } = mount(t, headerFixture);
  const copied = [];
  window.SpeedVideosView = { copyText: async value => { copied.push(value); } };
  const thread = document.querySelector("[data-customer-service-id]");
  document.getElementById("erp-fields").remove();
  poll();
  thread.dataset.customerServiceId = "ticket-b";
  thread.dataset.protocol = "OPA20264159999";
  poll();
  assert.equal(document.querySelector('[data-kind="protocol"]').lastElementChild.textContent, "OPA20264159999");
  document.querySelector('[data-kind="protocol"]').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copied, ["OPA20264159999"]);
  const old = document.querySelector('[data-kind="protocol"]');
  document.body.innerHTML = headerFixture;
  old.click(); await Promise.resolve();
  assert.deepEqual(copied, ["OPA20264159999"]);
  poll(); poll();
  assert.equal(document.querySelectorAll(".opa-atendimento-header-copy").length, 1);
});

test("header copy reports failures and copies through the fallback when needed", async (t) => {
  const { window, document } = mount(t, headerFixture);
  Object.defineProperty(window.navigator, "clipboard", {
    configurable: true, value: { writeText: async () => { throw new Error("Clipboard indisponível"); } },
  });
  const protocol = document.querySelector('[data-kind="protocol"]');
  protocol.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(protocol.dataset.copyState, "error");
  delete window.navigator.clipboard;
  let copied = "";
  document.execCommand = command => {
    assert.equal(command, "copy");
    copied = document.activeElement.value;
    return true;
  };
  protocol.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(copied, "OPA20264152431");
  assert.equal(document.querySelector("textarea"), null);
});
