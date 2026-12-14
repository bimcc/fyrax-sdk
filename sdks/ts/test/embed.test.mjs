import assert from "node:assert/strict";
import test from "node:test";

import {
  FYRA_MFE_PROTOCOL,
  createFyraEmbedBridge,
  createFyraHostBridge,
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
    dispatchMessage(originArg, data, sourceArg = embeddedIframe ? mockParent : mockWindow) {
      const event = { origin: originArg, source: sourceArg, data };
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
    mockParent,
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

test("Guest onNavigate advertises spa-navigate, enforces trusted origin, and replies fyra:mfe:ack", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const navigated = [];
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext() {},
      onNavigate(payload, origin) {
        navigated.push({ payload, origin });
        if (payload.route === "/blocked") return false;
        if (payload.route === "/boom") throw new Error("Route crashed");
        return { activeRoute: payload.route, moduleKey: payload.moduleKey };
      },
    });

    // Initial fyra:mfe:ready automatically advertises 'spa-navigate'
    assert.ok(env.postedToParent[0].msg.capabilities.includes("spa-navigate"));

    // Untrusted origin is ignored
    env.mockWindow.dispatchMessage("https://evil.example", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:navigate",
      requestId: "nav-evil",
      route: "/orders",
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(navigated.length, 0);

    // Trusted origin succeeds & sends ok: true ack
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:navigate",
      requestId: "nav-1",
      route: "/orders/42",
      moduleKey: "orders",
      query: { tab: "bom" },
      replace: true,
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(navigated.length, 1);
    assert.equal(navigated[0].payload.route, "/orders/42");
    assert.equal(navigated[0].payload.moduleKey, "orders");
    assert.deepEqual(navigated[0].payload.query, { tab: "bom" });
    assert.equal(navigated[0].payload.replace, true);
    const okAck = env.postedToParent.at(-1);
    assert.equal(okAck.targetOrigin, "https://fyrax.bimcc.com");
    assert.equal(okAck.msg.type, "fyra:mfe:ack");
    assert.equal(okAck.msg.requestId, "nav-1");
    assert.equal(okAck.msg.ok, true);
    assert.deepEqual(okAck.msg.result, { activeRoute: "/orders/42", moduleKey: "orders" });

    // Declined route replies ok: false
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:navigate",
      requestId: "nav-2",
      route: "/blocked",
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(env.postedToParent.at(-1).msg.ok, false);
    assert.equal(env.postedToParent.at(-1).msg.code, "navigation_declined");

    // Throwing handler replies ok: false with error message
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:navigate",
      requestId: "nav-3",
      route: "/boom",
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(env.postedToParent.at(-1).msg.ok, false);
    assert.equal(env.postedToParent.at(-1).msg.error, "Route crashed");

    // Unsubscribing dynamic onNavigate causes not_supported ack
    const off = bridge.onNavigate(() => true);
    off();
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:navigate",
      requestId: "nav-4",
      route: "/after-off",
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(env.postedToParent.at(-1).msg.ok, false);
    assert.equal(env.postedToParent.at(-1).msg.code, "not_supported");

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraHostBridge enforces origin + event.source, handles ready/resize/action/event, sendContext/sendTheme, and navigate ack/timeout", async () => {
  assert.throws(
    () =>
      createFyraHostBridge({
        iframe: { contentWindow: null },
        allowedGuestOrigins: ["*"],
      }),
    /allowedGuestOrigins/
  );

  const listeners = new Set();
  const postedToGuest = [];
  const guestWindow = {
    postMessage(msg, targetOrigin) {
      postedToGuest.push({ msg, targetOrigin });
    },
  };
  const spoofWindow = { postMessage() {} };
  const mockHostWindow = {
    addEventListener(type, fn) {
      if (type === "message") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "message") listeners.delete(fn);
    },
    dispatchMessage(origin, source, data) {
      for (const fn of [...listeners]) fn({ origin, source, data });
    },
  };

  const prevWindow = globalThis.window;
  globalThis.window = mockHostWindow;
  try {
    const readyEvents = [];
    const resizeEvents = [];
    const actionEvents = [];
    const busEvents = [];

    const host = createFyraHostBridge({
      iframe: { contentWindow: guestWindow },
      allowedGuestOrigins: ["https://erp.partner.local"],
      onReady(payload, origin) {
        readyEvents.push({ payload, origin });
      },
      onResize(height, origin) {
        resizeEvents.push({ height, origin });
      },
      onAction(action, payload, meta) {
        actionEvents.push({ action, payload, meta });
        if (action === "set-dirty") return { dirty: payload.dirty };
        return { ok: true };
      },
      onEvent(topic, payload, origin) {
        busEvents.push({ topic, payload, origin });
      },
    });

    // Spoofed event.source from another frame on the SAME origin is rejected!
    mockHostWindow.dispatchMessage("https://erp.partner.local", spoofWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ready",
      capabilities: ["spa-navigate"],
    });
    assert.equal(readyEvents.length, 0);

    // Untrusted origin with real source is rejected!
    mockHostWindow.dispatchMessage("https://evil.example", guestWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ready",
      capabilities: ["spa-navigate"],
    });
    assert.equal(readyEvents.length, 0);

    // Authentic guest ready
    mockHostWindow.dispatchMessage("https://erp.partner.local", guestWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ready",
      instanceId: "mfe-1",
      title: "ERP Workorder",
      capabilities: ["spa-navigate", "dirty-guard"],
    });
    assert.equal(readyEvents.length, 1);
    assert.equal(host.hasGuestCapability("spa-navigate"), true);
    assert.deepEqual(host.getGuestCapabilities(), ["spa-navigate", "dirty-guard"]);

    // sendContext & sendTheme never use "*"
    assert.equal(
      host.sendContext(
        {
          ticket: "tk_host_1234567890123456",
          clientId: "erp-wo",
          appKey: "erp-workorder",
          projectKey: "proj-alpha",
          tenantId: "t1",
          tenantCode: "acme",
          workspaceId: "ws1",
          theme: "dark",
          surface: "web",
          mobileMode: "responsive_web",
          themeTokens: { "--fyra-primary": "#3080ff" },
          verifyEndpoint: "https://fyrax.bimcc.com/api/v1/oauth2/embed-tickets:verify",
        },
        { includeLegacyAlias: true }
      ),
      true
    );
    assert.equal(postedToGuest[0].targetOrigin, "https://erp.partner.local");
    assert.equal(postedToGuest[0].msg.type, "fyra:mfe:context");
    assert.equal(postedToGuest[0].msg.appKey, "erp-workorder");
    assert.equal(postedToGuest[1].msg.type, "MFE_INIT_CONTEXT");

    assert.equal(host.sendTheme("light", { accentColor: "#2563EB" }), true);
    assert.equal(postedToGuest.at(-1).msg.type, "MFE_THEME_CHANGE");

    // Resize, action + ack, and event bus
    mockHostWindow.dispatchMessage("https://erp.partner.local", guestWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:resize",
      height: 640,
    });
    assert.deepEqual(resizeEvents, [{ height: 640, origin: "https://erp.partner.local" }]);

    mockHostWindow.dispatchMessage("https://erp.partner.local", guestWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:action",
      requestId: "act-1",
      action: "set-dirty",
      payload: { dirty: true, reason: "Unsaved form" },
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(actionEvents.length, 1);
    assert.equal(postedToGuest.at(-1).msg.type, "fyra:mfe:ack");
    assert.equal(postedToGuest.at(-1).msg.requestId, "act-1");
    assert.equal(postedToGuest.at(-1).msg.ok, true);

    mockHostWindow.dispatchMessage("https://erp.partner.local", guestWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:event",
      topic: "wo.selected",
      payload: { id: "WO-9" },
    });
    assert.equal(busEvents.length, 1);
    assert.equal(busEvents[0].topic, "wo.selected");

    // Host -> Guest navigate() resolves on matching ack
    const navPromise = host.navigate({
      route: "/workorders/WO-9",
      moduleKey: "workorders",
      query: { view: "detail" },
      replace: false,
    });
    const navMsg = postedToGuest.at(-1).msg;
    assert.equal(navMsg.type, "fyra:mfe:navigate");
    assert.equal(navMsg.route, "/workorders/WO-9");
    assert.equal(navMsg.moduleKey, "workorders");
    mockHostWindow.dispatchMessage("https://erp.partner.local", guestWindow, {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: navMsg.requestId,
      ok: true,
      result: { route: "/workorders/WO-9" },
    });
    const navAck = await navPromise;
    assert.equal(navAck.ok, true);
    assert.deepEqual(navAck.result, { route: "/workorders/WO-9" });

    // Host -> Guest navigate() timeout resolves cleanly with code: 'timeout'
    const timeoutAck = await host.navigate({ route: "/slow" }, { timeoutMs: 60 });
    assert.equal(timeoutAck.ok, false);
    assert.equal(timeoutAck.code, "timeout");

    host.destroy();
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test("Guest createFyraEmbedBridge rejects non-parent event.source (sibling iframe/popup) and sanitizes unsafe CSS themeTokens + caps at 64", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const receivedContexts = [];
    const receivedNavigates = [];
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext(ctx) {
        receivedContexts.push(ctx);
      },
      onNavigate(payload) {
        receivedNavigates.push(payload);
        return { ok: true };
      },
    });

    const siblingIframe = { postMessage() {} };
    // Even with a trusted origin, messages from a sibling iframe or window self MUST be ignored!
    env.mockWindow.dispatchMessage(
      "https://fyrax.bimcc.com",
      {
        protocol: FYRA_MFE_PROTOCOL,
        type: "fyra:mfe:context",
        ticket: "spoofed-sibling-ticket",
        theme: "dark",
      },
      siblingIframe
    );
    env.mockWindow.dispatchMessage(
      "https://fyrax.bimcc.com",
      {
        protocol: FYRA_MFE_PROTOCOL,
        type: "fyra:mfe:navigate",
        requestId: "nav-spoof",
        route: "/hijack",
      },
      env.mockWindow
    );
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(receivedContexts.length, 0);
    assert.equal(receivedNavigates.length, 0);

    // Authentic parent message with malicious CSS injection payloads + >64 tokens
    const rawTokens = {
      "--fyra-safe-color": "#2563EB",
      "--fyra-url-attack": "url(https://evil.example/leak.png)",
      "--fyra-imageset": "image-set(url(x.png) 1x)",
      "--fyra-expr": "expression(alert(1))",
      "--fyra-js": "javascript:alert(1)",
      "--fyra-import": "@import 'https://evil.example/a.css'",
      "--fyra-semi": "#fff; background: red",
      "--fyra-braces": "#fff } body { display: none",
      "--fyra-angle": "<script>alert(1)</script>",
      "--fyra-backslash": "#fff\\003b",
      "--fyra-ctrl": "#fff\u0007",
      "not-fyra-prefix": "#000000",
    };
    for (let i = 0; i < 80; i += 1) {
      rawTokens[`--fyra-extra-${i}`] = `#${String(i).padStart(6, "0")}`;
    }

    env.mockWindow.dispatchMessage(
      "https://fyrax.bimcc.com",
      {
        protocol: FYRA_MFE_PROTOCOL,
        type: "fyra:mfe:context",
        ticket: "tk_real_parent_001",
        theme: "light",
        themeTokens: rawTokens,
      },
      env.mockParent
    );

    assert.equal(receivedContexts.length, 1);
    const tokens = receivedContexts[0].themeTokens;
    assert.equal(tokens["--fyra-safe-color"], "#2563EB");
    assert.equal(tokens["--fyra-url-attack"], undefined);
    assert.equal(tokens["--fyra-imageset"], undefined);
    assert.equal(tokens["--fyra-expr"], undefined);
    assert.equal(tokens["--fyra-js"], undefined);
    assert.equal(tokens["--fyra-import"], undefined);
    assert.equal(tokens["--fyra-semi"], undefined);
    assert.equal(tokens["--fyra-braces"], undefined);
    assert.equal(tokens["--fyra-angle"], undefined);
    assert.equal(tokens["--fyra-backslash"], undefined);
    assert.equal(tokens["--fyra-ctrl"], undefined);
    assert.equal(tokens["not-fyra-prefix"], undefined);
    assert.equal(Object.keys(tokens).length, 64);

    bridge.destroy();
  } finally {
    env.restore();
  }
});
