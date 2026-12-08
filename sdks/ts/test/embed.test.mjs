import assert from "node:assert/strict";
import test from "node:test";

import {
  FYRA_MFE_PROTOCOL,
  createFyraEmbedBridge,
  isEmbeddedInFyraBox,
} from "../dist/embed.js";

function installMockWindow({
  origin = "https://app.bimcc.com",
  embeddedIframe = true,
  hasMobileBridge = false,
} = {}) {
  const listeners = new Set();
  const postedToParent = [];
  const postedToSelf = [];

  const mockParent = {
    postMessage(msg, targetOrigin) {
      postedToParent.push({ msg, targetOrigin });
    },
  };

  const mockWindow = {
    location: { origin, search: "" },
    addEventListener(type, fn) {
      if (type === "message") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "message") listeners.delete(fn);
    },
    postMessage(msg, targetOrigin) {
      postedToSelf.push({ msg, targetOrigin });
    },
    dispatchMessage(originArg, data) {
      const event = { origin: originArg, data };
      for (const fn of [...listeners]) fn(event);
    },
  };

  mockWindow.self = mockWindow;
  mockWindow.top = embeddedIframe ? mockParent : mockWindow;
  mockWindow.parent = embeddedIframe ? mockParent : mockWindow;
  if (hasMobileBridge) {
    mockWindow.FyraMobileBridge = { postMessage() {} };
  }

  const prevWindow = globalThis.window;
  globalThis.window = mockWindow;

  return {
    mockWindow,
    postedToParent,
    postedToSelf,
    restore() {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
    },
  };
}

test("createFyraEmbedBridge rejects wildcard '*' allowedHostOrigins", () => {
  assert.throws(
    () =>
      createFyraEmbedBridge({
        allowedHostOrigins: ["*"],
        onInitContext() {},
      }),
    /allowedHostOrigins/
  );
});

test("ADR-011 5-pillar superset: dual ready handshake, ticket dedupe, RPC acks, and event bus", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    assert.equal(isEmbeddedInFyraBox(), true);

    const receivedContexts = [];
    const receivedThemes = [];
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      capabilities: ["notify", "dirty-guard"],
      onInitContext(ctx, origin) {
        receivedContexts.push({ ctx, origin });
      },
      onThemeChange(theme, origin, accent) {
        receivedThemes.push({ theme, origin, accent });
      },
    });

    // Dual handshake: emits canonical fyra:mfe:ready + legacy MFE_READY
    assert.equal(env.postedToParent.length, 2);
    assert.equal(env.postedToParent[0].targetOrigin, "https://fyrax.bimcc.com");
    assert.equal(env.postedToParent[0].msg.protocol, FYRA_MFE_PROTOCOL);
    assert.equal(env.postedToParent[0].msg.type, "fyra:mfe:ready");
    assert.deepEqual(env.postedToParent[0].msg.capabilities, ["notify", "dirty-guard"]);
    assert.equal(env.postedToParent[1].msg.type, "MFE_READY");

    // Untrusted origin is silently ignored
    env.mockWindow.dispatchMessage("https://evil.example", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "stolen-ticket",
      theme: "dark",
    });
    assert.equal(receivedContexts.length, 0);

    // Host replies with canonical fyra:mfe:context
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_once_123",
      clientId: "fyravms",
      moduleKey: "vms",
      tenantId: "t1",
      tenantCode: "bimcc",
      workspaceId: "ws1",
      userName: "Alice",
      theme: "light",
      accentColor: "#2563EB",
      themeTokens: { "--fyra-brand": "#2563EB", "invalid-key": "drop" },
      locale: "zh-CN",
      verifyEndpoint: "https://fyrax.bimcc.com/api/v1/oauth2/embed-tickets:verify",
      platform: "fyrax-web",
      hostCapabilities: ["notify", "navigate", "set-title", "refresh-ticket"],
    });

    // Duplicate legacy MFE_INIT_CONTEXT with the SAME ticket must NOT double-fire onInitContext
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_INIT_CONTEXT",
      payload: {
        ticket: "tk_once_123",
        clientId: "fyravms",
        theme: "light",
      },
    });

    assert.equal(receivedContexts.length, 1);
    assert.equal(receivedContexts[0].ctx.ticket, "tk_once_123");
    assert.equal(receivedContexts[0].ctx.accentColor, "#2563EB");
    assert.deepEqual(receivedContexts[0].ctx.themeTokens, { "--fyra-brand": "#2563EB" });
    assert.equal(bridge.hasHostCapability("notify"), true);
    assert.equal(bridge.hasHostCapability("ar.open"), false);
    assert.equal(bridge.getContext()?.userName, "Alice");

    // Pillar 1: reportResize clamps height into 1..4000
    assert.equal(bridge.reportResize(5000), true);
    const resizeMsg = env.postedToParent.at(-1).msg;
    assert.equal(resizeMsg.type, "fyra:mfe:resize");
    assert.equal(resizeMsg.height, 4000);

    // Pillar 2: legacy MFE_THEME_CHANGE updates theme & invokes callback
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      theme: "dark",
      accentColor: "#0EA5E9",
    });
    assert.equal(receivedThemes.length, 1);
    assert.deepEqual(receivedThemes[0], {
      theme: "dark",
      origin: "https://fyrax.bimcc.com",
      accent: "#0EA5E9",
    });
    assert.equal(bridge.getContext()?.theme, "dark");

    // Pillar 3: RPC actions with requestId ack (setTitle + requestRefreshTicket)
    const titlePromise = bridge.setTitle("VMS 巡检");
    const titleReq = env.postedToParent.at(-1).msg;
    assert.equal(titleReq.type, "fyra:mfe:action");
    assert.equal(titleReq.action, "set-title");
    assert.equal(titleReq.payload.title, "VMS 巡检");
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: titleReq.requestId,
      ok: true,
      result: { title: "VMS 巡检" },
    });
    const titleAck = await titlePromise;
    assert.equal(titleAck.ok, true);
    assert.equal(titleAck.title, "VMS 巡检");

    const refreshPromise = bridge.requestRefreshTicket();
    const refreshReq = env.postedToParent.at(-1).msg;
    assert.equal(refreshReq.action, "refresh-ticket");
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: refreshReq.requestId,
      ok: true,
      result: { ticket: "tk_refreshed_456" },
    });
    const refreshAck = await refreshPromise;
    assert.equal(refreshAck.ticket, "tk_refreshed_456");
    assert.equal(bridge.getContext()?.ticket, "tk_refreshed_456");

    // Pillar 4: Cross-app event bus (emitEvent + specific & wildcard onEvent)
    const events = [];
    const offSpecific = bridge.onEvent("bim.element.selected", (payload, topic) => {
      events.push({ scope: "specific", topic, payload });
    });
    const offWildcard = bridge.onEvent("*", (payload, topic) => {
      events.push({ scope: "wildcard", topic, payload });
    });
    assert.equal(bridge.emitEvent("bim.element.selected", { guid: "elem-99" }), true);
    assert.equal(env.postedToParent.at(-1).msg.type, "fyra:mfe:event");

    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:event",
      topic: "bim.element.selected",
      payload: { guid: "elem-100" },
    });
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], {
      scope: "specific",
      topic: "bim.element.selected",
      payload: { guid: "elem-100" },
    });
    offSpecific();
    offWildcard();

    // Error ack rejects cleanly
    const badPromise = bridge.notify({ type: "info", message: "hello" });
    const badReq = env.postedToParent.at(-1).msg;
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: badReq.requestId,
      ok: false,
      error: "Host notification disabled",
    });
    await assert.rejects(badPromise, /Host notification disabled/);

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("FyraX-Mobile top-level WebView mode routes messages via window + FyraMobileBridge", async () => {
  const env = installMockWindow({
    origin: "https://fyra.bimcc.com:8443",
    embeddedIframe: false,
    hasMobileBridge: true,
  });
  try {
    assert.equal(isEmbeddedInFyraBox(), true);

    let gotCtx = null;
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext(ctx) {
        gotCtx = ctx;
      },
    });

    // Posted canonical ready to self window with selfOrigin
    assert.equal(env.postedToSelf.length, 1);
    assert.equal(env.postedToSelf[0].targetOrigin, "https://fyra.bimcc.com:8443");
    assert.equal(env.postedToSelf[0].msg.type, "fyra:mfe:ready");

    // Mobile host shim responds on selfOrigin with mobile hardware capabilities
    env.mockWindow.dispatchMessage("https://fyra.bimcc.com:8443", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_mobile_777",
      platform: "fyrax-mobile",
      hostCapabilities: ["notify", "ar.open", "filebox.pick", "chat.shareCard"],
      theme: "light",
    });

    assert.equal(gotCtx?.ticket, "tk_mobile_777");
    assert.equal(bridge.hasHostCapability("ar.open"), true);
    assert.equal(bridge.hasHostCapability("filebox.pick"), true);
    bridge.destroy();
  } finally {
    env.restore();
  }
});
