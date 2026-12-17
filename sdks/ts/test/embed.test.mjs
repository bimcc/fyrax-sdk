import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FYRA_DESKTOP_APP_ORIGIN,
  FYRA_MFE_PROTOCOL,
  IGNORABLE_EMBED_ERROR_CODES,
  createFyraEmbedAuthController,
  createFyraEmbedBridge,
  createFyraHostBridge,
  isEmbeddedInFyraBox,
  isIgnorableEmbedAbortError,
  normalizeOrigin,
} from "../dist/embed.js";
import * as rootSdk from "../dist/index.js";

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

    // Pillar 2: initial fyra:mfe:context delivered theme="light" once (no duplicate on MFE_INIT_CONTEXT),
    // and legacy MFE_THEME_CHANGE updates theme to "dark" & invokes callback
    assert.equal(receivedThemes.length, 1);
    assert.deepEqual(receivedThemes[0], {
      theme: "light",
      origin: "https://fyrax.bimcc.com",
      accent: "#2563EB",
    });

    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      theme: "dark",
      accentColor: "#0EA5E9",
    });
    assert.equal(receivedThemes.length, 2);
    assert.deepEqual(receivedThemes[1], {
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

test("normalizeOrigin allows http(s) and exact dsh-app://app while rejecting unsafe/arbitrary origins", () => {
  assert.equal(FYRA_DESKTOP_APP_ORIGIN, "dsh-app://app");
  assert.equal(normalizeOrigin("https://fyrax.bimcc.com"), "https://fyrax.bimcc.com");
  assert.equal(normalizeOrigin("https://fyra.bimcc.com:8444/workspace"), "https://fyra.bimcc.com:8444");
  assert.equal(normalizeOrigin("http://127.0.0.1:5173/"), "http://127.0.0.1:5173");
  assert.equal(normalizeOrigin("dsh-app://app"), "dsh-app://app");
  assert.equal(normalizeOrigin("dsh-app://app/"), "dsh-app://app");
  assert.equal(normalizeOrigin("dsh-app://app/workbench?tab=1"), "dsh-app://app");
  assert.equal(normalizeOrigin("DSH-APP://APP"), "dsh-app://app");

  for (const invalid of [
    "",
    "*",
    "dsh-app://evil",
    "dsh-app://app.evil.com",
    "dsh-app://app:8080",
    "dsh-app://user:pass@app",
    "dsh-app:app",
    "dsh-app:///app",
    "javascript:alert(1)",
    "data:text/html,<h1>hi</h1>",
    "file:///etc/passwd",
    "https://user:pass@fyrax.bimcc.com",
    "null",
  ]) {
    assert.equal(normalizeOrigin(invalid), null, `Expected normalizeOrigin(${JSON.stringify(invalid)}) to return null`);
  }
});

test("isEmbeddedInFyraBox recognizes ?embed=fyrax-desktop and standard embed query flags", () => {
  const env = installMockWindow({ embeddedIframe: false, hasMobileBridge: false });
  try {
    for (const search of [
      "?embed=fyrax-desktop",
      "?embed=fyrax-web",
      "?embed=fyrabox",
      "?embed=1",
      "?embedded=1",
      "?embed=true",
    ]) {
      env.mockWindow.location.search = search;
      assert.equal(isEmbeddedInFyraBox(), true, `Expected ${search} to report embedded=true`);
    }
    for (const search of ["", "?embed=0", "?embed=other", "?foo=bar"]) {
      env.mockWindow.location.search = search;
      assert.equal(isEmbeddedInFyraBox(), false, `Expected ${search} to report embedded=false`);
    }
  } finally {
    env.restore();
  }
});

test("FyraX-Desktop dsh-app://app strict handshake, hostChrome negotiation, and RPC without '*'", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const receivedContexts = [];
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["dsh-app://app", "dsh-app://evil", "javascript:alert(1)"],
      onInitContext(ctx, origin) {
        receivedContexts.push({ ctx, origin });
      },
    });

    // Ready messages posted strictly to dsh-app://app (never '*' or dsh-app://evil)
    assert.equal(env.postedToParent.length, 2);
    assert.equal(env.postedToParent[0].targetOrigin, "dsh-app://app");
    assert.equal(env.postedToParent[0].msg.type, "fyra:mfe:ready");
    assert.equal(env.postedToParent[1].targetOrigin, "dsh-app://app");
    assert.equal(env.postedToParent[1].msg.type, "MFE_READY");

    // Arbitrary dsh-app:// origin is rejected even from window.parent
    env.mockWindow.dispatchMessage("dsh-app://evil", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_evil_desktop",
      theme: "dark",
    });
    assert.equal(receivedContexts.length, 0);

    // Exact dsh-app://app origin succeeds with hostCapabilities object (`hostChrome: false`)
    env.mockWindow.dispatchMessage("dsh-app://app", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_desktop_001",
      clientId: "fyrabim",
      moduleKey: "models",
      tenantId: "t-desktop",
      tenantCode: "bimcc",
      workspaceId: "ws-desktop",
      theme: "dark",
      paletteId: "indigo",
      accentColor: "#6366f1",
      locale: "zh-CN",
      verifyEndpoint: "https://fyrax.bimcc.com/api/v1/oauth2/embed-tickets:verify",
      platform: "fyrax-desktop",
      surface: "desktop",
      hostCapabilities: {
        hostChrome: false,
        capabilities: ["notify", "set-title", "refresh-ticket"],
      },
    });

    assert.equal(receivedContexts.length, 1);
    assert.equal(receivedContexts[0].origin, "dsh-app://app");
    assert.equal(receivedContexts[0].ctx.platform, "fyrax-desktop");
    assert.equal(receivedContexts[0].ctx.paletteId, "indigo");
    assert.equal(receivedContexts[0].ctx.hostChrome, false);
    assert.equal(bridge.hasHostCapability("hostChrome"), false);
    assert.equal(bridge.hasHostCapability("notify"), true);
    assert.equal(bridge.hasHostCapability("refresh-ticket"), true);

    // Subsequent RPC uses exact targetOrigin "dsh-app://app"
    const titlePromise = bridge.setTitle("Desktop Tab");
    const lastPost = env.postedToParent.at(-1);
    assert.equal(lastPost.targetOrigin, "dsh-app://app");
    assert.equal(lastPost.msg.action, "set-title");
    env.mockWindow.dispatchMessage("dsh-app://app", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: lastPost.msg.requestId,
      ok: true,
      result: { title: "Desktop Tab" },
    });
    const ack = await titlePromise;
    assert.equal(ack.ok, true);

    // Updating hostChrome: true (e.g. FyraX-Web style top-level flag) flips hasHostCapability("hostChrome")
    env.mockWindow.dispatchMessage("dsh-app://app", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "light",
      hostChrome: true,
    });
    assert.equal(bridge.getContext()?.hostChrome, true);
    assert.equal(bridge.hasHostCapability("hostChrome"), true);

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("paletteId, onLocaleChange, and onThemeTokensChange fire on initial and subsequent context/theme updates without duplicates", () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const localeEvents = [];
    const tokenEvents = [];
    const legacyThemes = [];

    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext() {},
      onThemeChange(theme, origin, accentColor) {
        legacyThemes.push({ theme, origin, accentColor });
      },
      onLocaleChange(locale, origin) {
        localeEvents.push({ locale, origin });
      },
      onThemeTokensChange(payload, origin) {
        tokenEvents.push({ payload, origin });
      },
    });

    // 1. Initial fyra:mfe:context triggers both onLocaleChange and onThemeTokensChange
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_wave1_001",
      theme: "light",
      paletteId: "indigo",
      accentColor: "#4f46e5",
      themeTokens: {
        "--fyra-accent": "#4f46e5",
        "--fyra-accent-hover": "#4338ca",
      },
      locale: "zh-CN",
      hostChrome: true,
      hostCapabilities: ["notify", "navigate"],
    });

    assert.deepEqual(localeEvents, [{ locale: "zh-CN", origin: "https://fyrax.bimcc.com" }]);
    assert.deepEqual(tokenEvents, [
      {
        origin: "https://fyrax.bimcc.com",
        payload: {
          theme: "light",
          paletteId: "indigo",
          accentColor: "#4f46e5",
          themeTokens: {
            "--fyra-accent": "#4f46e5",
            "--fyra-accent-hover": "#4338ca",
          },
        },
      },
    ]);
    assert.equal(bridge.getContext()?.paletteId, "indigo");
    assert.equal(bridge.getContext()?.hostChrome, true);

    // 2. Duplicate MFE_INIT_CONTEXT with identical theme/locale does NOT double-fire callbacks
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_INIT_CONTEXT",
      payload: {
        ticket: "tk_wave1_001",
        theme: "light",
        paletteId: "indigo",
        accentColor: "#4f46e5",
        locale: "zh-CN",
      },
    });
    assert.equal(localeEvents.length, 1);
    assert.equal(tokenEvents.length, 1);

    // 3. Subsequent locale-only fyra:mfe:context fires onLocaleChange and preserves theme/palette
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      locale: "en-US",
    });
    assert.equal(localeEvents.length, 2);
    assert.deepEqual(localeEvents[1], { locale: "en-US", origin: "https://fyrax.bimcc.com" });
    assert.equal(tokenEvents.length, 1);
    assert.equal(bridge.getContext()?.locale, "en-US");
    assert.equal(bridge.getContext()?.theme, "light");
    assert.equal(bridge.getContext()?.paletteId, "indigo");

    // 4. Subsequent fyra:mfe:context changing paletteId + theme fires onThemeTokensChange without resetting locale
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "dark",
      paletteId: "emerald",
      accentColor: "#14b8a6",
      themeTokens: { "--fyra-accent": "#14b8a6" },
    });
    assert.equal(localeEvents.length, 2);
    assert.equal(bridge.getContext()?.locale, "en-US");
    assert.equal(tokenEvents.length, 2);
    assert.deepEqual(tokenEvents[1], {
      origin: "https://fyrax.bimcc.com",
      payload: {
        theme: "dark",
        paletteId: "emerald",
        accentColor: "#14b8a6",
        themeTokens: { "--fyra-accent": "#14b8a6" },
      },
    });

    // 5. Subsequent MFE_THEME_CHANGE updating paletteId, accentColor, and themeTokens fires callbacks
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      theme: "light",
      paletteId: "amber",
      accentColor: "#d97706",
      themeTokens: {
        "--fyra-accent": "#d97706",
        "--fyra-accent-hover": "#b45309",
      },
    });
    assert.equal(tokenEvents.length, 3);
    assert.deepEqual(tokenEvents[2], {
      origin: "https://fyrax.bimcc.com",
      payload: {
        theme: "light",
        paletteId: "amber",
        accentColor: "#d97706",
        themeTokens: {
          "--fyra-accent": "#d97706",
          "--fyra-accent-hover": "#b45309",
        },
      },
    });
    assert.equal(legacyThemes.at(-1)?.theme, "light");
    assert.equal(legacyThemes.at(-1)?.accentColor, "#d97706");
    assert.equal(bridge.getContext()?.paletteId, "amber");
    assert.equal(bridge.getContext()?.accentColor, "#d97706");

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraHostBridge forwards paletteId/hostChrome and supports dsh-app://app origin", () => {
  const listeners = new Set();
  const postedToGuest = [];
  const guestWindow = {
    postMessage(msg, targetOrigin) {
      postedToGuest.push({ msg, targetOrigin });
    },
  };
  const mockHostWindow = {
    addEventListener(type, fn) {
      if (type === "message") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "message") listeners.delete(fn);
    },
  };
  const prevWindow = globalThis.window;
  globalThis.window = mockHostWindow;
  try {
    const host = createFyraHostBridge({
      iframe: { contentWindow: guestWindow },
      allowedGuestOrigins: ["dsh-app://app"],
    });

    assert.equal(
      host.sendContext({
        ticket: "tk_desktop_host_1234",
        theme: "dark",
        paletteId: "violet",
        accentColor: "#8b5cf6",
        hostCapabilities: { hostChrome: false, notify: true },
      }),
      true
    );
    assert.equal(postedToGuest[0].targetOrigin, "dsh-app://app");
    assert.equal(postedToGuest[0].msg.paletteId, "violet");
    assert.equal(postedToGuest[0].msg.hostChrome, false);

    assert.equal(
      host.sendTheme("light", {
        paletteId: "ocean",
        accentColor: "#2563eb",
        themeTokens: { "--fyra-accent": "#2563eb" },
      }),
      true
    );
    const canonicalThemeMsg = postedToGuest.at(-2).msg;
    const legacyThemeMsg = postedToGuest.at(-1).msg;
    assert.equal(canonicalThemeMsg.type, "fyra:mfe:context");
    assert.equal(canonicalThemeMsg.paletteId, "ocean");
    assert.equal(legacyThemeMsg.type, "MFE_THEME_CHANGE");
    assert.equal(legacyThemeMsg.paletteId, "ocean");
    assert.deepEqual(legacyThemeMsg.themeTokens, { "--fyra-accent": "#2563eb" });

    host.destroy();
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test("contracts/fyra-mfe-v1.schema.json declares paletteId, hostChrome, and hostCapabilities on context and theme messages", () => {
  const schema = JSON.parse(
    readFileSync(new URL("../../../contracts/fyra-mfe-v1.schema.json", import.meta.url), "utf8")
  );
  const byType = new Map(
    schema.oneOf.map((entry) => [entry?.properties?.type?.const, entry])
  );

  const contextProps = byType.get("fyra:mfe:context")?.properties;
  assert.ok(contextProps?.paletteId, "fyra:mfe:context must declare paletteId");
  assert.equal(contextProps?.hostChrome?.type, "boolean");
  assert.ok(Array.isArray(contextProps?.hostCapabilities?.oneOf));
  assert.equal(
    contextProps.hostCapabilities.oneOf[1]?.properties?.hostChrome?.type,
    "boolean"
  );

  const legacyInitProps = byType.get("MFE_INIT_CONTEXT")?.properties?.payload?.properties;
  assert.ok(legacyInitProps?.paletteId, "MFE_INIT_CONTEXT.payload must declare paletteId");
  assert.equal(legacyInitProps?.hostChrome?.type, "boolean");
  assert.equal(
    legacyInitProps?.hostCapabilities?.oneOf?.[1]?.properties?.hostChrome?.type,
    "boolean"
  );

  const themeChangeProps = byType.get("MFE_THEME_CHANGE")?.properties;
  assert.ok(themeChangeProps?.paletteId, "MFE_THEME_CHANGE must declare paletteId");
  assert.ok(themeChangeProps?.themeTokens, "MFE_THEME_CHANGE must declare themeTokens");
  assert.equal(themeChangeProps?.hostChrome?.type, "boolean");
  assert.equal(
    themeChangeProps?.hostCapabilities?.oneOf?.[1]?.properties?.hostChrome?.type,
    "boolean"
  );
});

test("fyra:mfe:context accepts both flat and nested-payload envelopes and preserves all 6 hostCapabilities with hostChrome=true", () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const receivedContexts = [];
    const receivedLocales = [];
    const receivedThemes = [];
    const expectedCaps = [
      "notify",
      "navigate",
      "refresh-ticket",
      "set-title",
      "set-dirty",
      "document.origin",
    ];

    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext(ctx, origin) {
        receivedContexts.push({ ctx, origin });
      },
      onLocaleChange(locale, origin) {
        receivedLocales.push({ locale, origin });
      },
      onThemeTokensChange(payload, origin) {
        receivedThemes.push({ payload, origin });
      },
    });

    // 1. Nested-payload fyra:mfe:context (legacy emitter shape) with top-level precedence check
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "dark",
      payload: {
        ticket: "tk_nested_001",
        clientId: "fyrabim",
        moduleKey: "models",
        tenantId: "t-nested",
        tenantCode: "bimcc",
        workspaceId: "ws-nested",
        theme: "light", // overridden by top-level theme: "dark"
        paletteId: "ocean",
        accentColor: "#3b82f6",
        locale: "en-US",
        verifyEndpoint: "https://fyrax.bimcc.com/api/v1/oauth2/embed-tickets:verify",
        platform: "fyrax-web",
        hostCapabilities: {
          hostChrome: true,
          capabilities: expectedCaps,
        },
      },
    });

    assert.equal(receivedContexts.length, 1);
    const nestedCtx = receivedContexts[0].ctx;
    assert.equal(nestedCtx.ticket, "tk_nested_001");
    assert.equal(nestedCtx.theme, "dark");
    assert.equal(nestedCtx.paletteId, "ocean");
    assert.equal(nestedCtx.accentColor, "#3b82f6");
    assert.equal(nestedCtx.locale, "en-US");
    assert.equal(nestedCtx.hostChrome, true);
    assert.equal(bridge.hasHostCapability("hostChrome"), true);
    for (const cap of expectedCaps) {
      assert.equal(
        bridge.hasHostCapability(cap),
        true,
        `Expected nested payload hostCapabilities to preserve ${cap}`
      );
      assert.ok(
        nestedCtx.hostCapabilities?.includes(cap),
        `Expected ctx.hostCapabilities to contain ${cap}`
      );
    }
    assert.deepEqual(receivedLocales, [{ locale: "en-US", origin: "https://fyrax.bimcc.com" }]);
    assert.equal(receivedThemes.length, 1);
    assert.equal(receivedThemes[0].payload.theme, "dark");
    assert.equal(receivedThemes[0].payload.paletteId, "ocean");

    // 2. Canonical flat fyra:mfe:context envelope with hostChrome=true + all 6 capabilities
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_flat_002",
      clientId: "fyrabim",
      moduleKey: "models",
      tenantId: "t-flat",
      tenantCode: "bimcc",
      workspaceId: "ws-flat",
      theme: "light",
      paletteId: "indigo",
      accentColor: "#4f46e5",
      locale: "zh-CN",
      verifyEndpoint: "https://fyrax.bimcc.com/api/v1/oauth2/embed-tickets:verify",
      platform: "fyrax-web",
      hostCapabilities: {
        hostChrome: true,
        capabilities: expectedCaps,
      },
    });

    assert.equal(receivedContexts.length, 2);
    const flatCtx = receivedContexts[1].ctx;
    assert.equal(flatCtx.ticket, "tk_flat_002");
    assert.equal(flatCtx.theme, "light");
    assert.equal(flatCtx.paletteId, "indigo");
    assert.equal(flatCtx.locale, "zh-CN");
    assert.equal(flatCtx.hostChrome, true);
    assert.equal(bridge.hasHostCapability("hostChrome"), true);
    for (const cap of expectedCaps) {
      assert.equal(
        bridge.hasHostCapability(cap),
        true,
        `Expected flat payload hostCapabilities to preserve ${cap}`
      );
      assert.ok(
        flatCtx.hostCapabilities?.includes(cap),
        `Expected flat ctx.hostCapabilities to contain ${cap}`
      );
    }
    assert.deepEqual(receivedLocales[1], { locale: "zh-CN", origin: "https://fyrax.bimcc.com" });
    assert.equal(receivedThemes.length, 2);
    assert.equal(receivedThemes[1].payload.theme, "light");
    assert.equal(receivedThemes[1].payload.paletteId, "indigo");

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("IGNORABLE_EMBED_ERROR_CODES, isIgnorableEmbedAbortError, and root SDK re-exports", () => {
  for (const code of [
    "aborted",
    "abort",
    "cancelled",
    "canceled",
    "bridge_destroyed",
    "superseded",
    "aborterror",
  ]) {
    assert.equal(IGNORABLE_EMBED_ERROR_CODES.has(code), true, `Expected ${code} in IGNORABLE_EMBED_ERROR_CODES`);
    assert.equal(isIgnorableEmbedAbortError(code), true);
    assert.equal(isIgnorableEmbedAbortError(code.toUpperCase()), true);
  }

  const domAbort = new Error("The operation was aborted.");
  domAbort.name = "AbortError";
  assert.equal(isIgnorableEmbedAbortError(domAbort), true);

  const taggedSuperseded = Object.assign(new Error("newer op"), { code: "superseded" });
  assert.equal(isIgnorableEmbedAbortError(taggedSuperseded), true);

  const nestedCause = new Error("wrapper", { cause: { code: "bridge_destroyed" } });
  assert.equal(isIgnorableEmbedAbortError(nestedCause), true);

  const circular = {};
  circular.cause = circular;
  assert.equal(isIgnorableEmbedAbortError(circular), false);

  assert.equal(isIgnorableEmbedAbortError("ticket_exchange_failed"), false);
  assert.equal(isIgnorableEmbedAbortError("session_expired"), false);
  assert.equal(isIgnorableEmbedAbortError(new Error("HTTP 401 Unauthorized")), false);
  assert.equal(isIgnorableEmbedAbortError(null), false);
  assert.equal(isIgnorableEmbedAbortError(undefined), false);

  assert.equal(rootSdk.IGNORABLE_EMBED_ERROR_CODES, IGNORABLE_EMBED_ERROR_CODES);
  assert.equal(rootSdk.isIgnorableEmbedAbortError, isIgnorableEmbedAbortError);
  assert.equal(rootSdk.createFyraEmbedAuthController, createFyraEmbedAuthController);
});

test("createFyraEmbedBridge exposes trustedParentOrigin, addAllowedOrigins sanitization, and emitEmbedError origin/abort guards", () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext() {},
    });

    // Before first authenticated host message, trustedParentOrigin is null and emitEmbedError refuses to post
    assert.equal(bridge.trustedParentOrigin, null);
    const beforeCount = env.postedToParent.length;
    assert.equal(bridge.emitEmbedError("ticket_exchange_failed", "not locked yet"), false);
    assert.equal(env.postedToParent.length, beforeCount);

    // addAllowedOrigins sanitizes inputs and rejects wildcards / unsafe schemes
    bridge.addAllowedOrigins([
      "*",
      "javascript:alert(1)",
      "dsh-app://evil",
      "https://studio.bimcc.com/workspace?tab=1",
    ]);

    // Newly added valid origin is accepted and locks trustedParentOrigin
    env.mockWindow.dispatchMessage("https://studio.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "light",
      workspaceId: "ws-studio",
    });
    assert.equal(bridge.trustedParentOrigin, "https://studio.bimcc.com");

    // Ignorable abort/cancel/teardown codes MUST be suppressed and post zero messages
    const postCountBeforeSuppress = env.postedToParent.length;
    for (const ignorable of [
      "aborted",
      "ABORTED",
      "abort",
      "cancelled",
      "canceled",
      "bridge_destroyed",
      "superseded",
      "AbortError",
    ]) {
      assert.equal(
        bridge.emitEmbedError(ignorable, "should never reach host"),
        false,
        `Expected emitEmbedError(${JSON.stringify(ignorable)}) to return false`
      );
    }
    assert.equal(env.postedToParent.length, postCountBeforeSuppress);

    // Genuine fatal error posts strictly to locked trustedParentOrigin (never '*')
    assert.equal(bridge.emitEmbedError("ticket_exchange_failed", "Backend returned 401"), true);
    const emitted = env.postedToParent.at(-1);
    assert.equal(emitted.targetOrigin, "https://studio.bimcc.com");
    assert.equal(emitted.msg.protocol, FYRA_MFE_PROTOCOL);
    assert.equal(emitted.msg.type, "fyrax:embed-error");
    assert.equal(emitted.msg.code, "ticket_exchange_failed");
    assert.equal(emitted.msg.reason, "Backend returned 401");

    bridge.destroy();
    assert.equal(bridge.emitEmbedError("ticket_exchange_failed", "after destroy"), false);
  } finally {
    env.restore();
  }
});

test("requestRefreshTicket handles canonical ack, legacy fallback on unsupported_action and delay, real error no-fallback, and AbortSignal", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext() {},
    });

    // Lock origin with ticketless context
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "light",
      workspaceId: "ws-1",
    });

    // 1. Canonical fyra:mfe:action with workspaceId & appId -> single-delivery ack
    const p1 = bridge.requestRefreshTicket({ workspaceId: "ws-2", appId: "fyraoffice" });
    const req1 = env.postedToParent.at(-1);
    assert.equal(req1.targetOrigin, "https://fyrax.bimcc.com");
    assert.equal(req1.msg.type, "fyra:mfe:action");
    assert.equal(req1.msg.action, "refresh-ticket");
    assert.deepEqual(req1.msg.payload, { workspaceId: "ws-2", appId: "fyraoffice" });
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: req1.msg.requestId,
      ok: true,
      result: { ticket: "tk_canonical_1" },
    });
    const res1 = await p1;
    assert.equal(res1.ok, true);
    assert.equal(res1.ticket, "tk_canonical_1");

    // 2. Host replies unsupported_action:* -> immediate legacy fyrax:request-embed-ticket fallback
    const p2 = bridge.requestRefreshTicket({
      workspaceId: "ws-3",
      appId: "fyraoffice",
      timeoutMs: 2000,
      legacyFallbackDelayMs: 1000,
    });
    const req2 = env.postedToParent.at(-1);
    assert.equal(req2.msg.type, "fyra:mfe:action");
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: req2.msg.requestId,
      ok: false,
      code: "unsupported_action:refresh-ticket",
      error: "Action refresh-ticket is not supported",
    });
    const legacyReq2 = env.postedToParent.at(-1);
    assert.equal(legacyReq2.targetOrigin, "https://fyrax.bimcc.com");
    assert.equal(legacyReq2.msg.type, "fyrax:request-embed-ticket");
    assert.equal(legacyReq2.msg.requestId, req2.msg.requestId);
    assert.equal(legacyReq2.msg.appId, "fyraoffice");
    assert.equal(legacyReq2.msg.workspaceId, "ws-3");

    // Legacy host replies without protocol field
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      type: "fyrax:embed-ticket",
      requestId: req2.msg.requestId,
      ticket: "tk_legacy_unsupported_2",
    });
    const res2 = await p2;
    assert.equal(res2.ok, true);
    assert.equal(res2.ticket, "tk_legacy_unsupported_2");

    // 3. Silent legacy host -> bounded fallback delay dispatches fyrax:request-embed-ticket
    const p3 = bridge.requestRefreshTicket({
      workspaceId: "ws-4",
      appId: "fyrafilebox",
      timeoutMs: 500,
      legacyFallbackDelayMs: 40,
    });
    await new Promise((r) => setTimeout(r, 70));
    const legacyReq3 = env.postedToParent.at(-1);
    assert.equal(legacyReq3.msg.type, "fyrax:request-embed-ticket");
    assert.equal(legacyReq3.msg.workspaceId, "ws-4");
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      type: "fyrax:embed-ticket",
      ticket: "tk_legacy_delayed_3",
    });
    const res3 = await p3;
    assert.equal(res3.ticket, "tk_legacy_delayed_3");

    // 4. Genuine host rejection (NOT unsupported_action) rejects immediately with NO legacy fallback
    const countBefore4 = env.postedToParent.length;
    const p4 = bridge.requestRefreshTicket({ timeoutMs: 500, legacyFallbackDelayMs: 40 });
    const req4 = env.postedToParent.at(-1);
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: req4.msg.requestId,
      ok: false,
      code: "session_expired",
      error: "Parent session expired",
    });
    await assert.rejects(p4, (err) => {
      assert.equal(err.code, "session_expired");
      assert.match(err.message, /Parent session expired/);
      return true;
    });
    await new Promise((r) => setTimeout(r, 70));
    // Only the single canonical action was sent (no legacy fallback!)
    assert.equal(env.postedToParent.length, countBefore4 + 1);

    // 5. AbortSignal cancels cleanly with code: "aborted" and suppresses fallback timer
    const ac = new AbortController();
    const countBefore5 = env.postedToParent.length;
    const p5 = bridge.requestRefreshTicket({
      timeoutMs: 500,
      legacyFallbackDelayMs: 40,
      signal: ac.signal,
    });
    ac.abort();
    await assert.rejects(p5, (err) => {
      assert.equal(err.code, "aborted");
      assert.equal(isIgnorableEmbedAbortError(err), true);
      return true;
    });
    await new Promise((r) => setTimeout(r, 70));
    assert.equal(env.postedToParent.length, countBefore5 + 1);

    // Pre-aborted signal rejects synchronously without posting any message
    const countBefore6 = env.postedToParent.length;
    await assert.rejects(bridge.requestRefreshTicket({ signal: ac.signal }), (err) => {
      assert.equal(err.code, "aborted");
      return true;
    });
    assert.equal(env.postedToParent.length, countBefore6);

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraEmbedAuthController eliminates bootstrap race: urlTicket T1 + immediate sendReady + ticketless context during async loadConfig", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const exchangedTickets = [];
    const fatalErrors = [];
    let releaseConfig;
    const configGate = new Promise((resolve) => {
      releaseConfig = resolve;
    });

    let auth = null;
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      autoReady: false,
      onContext(ctx, origin) {
        return auth.handleHostContext(ctx, origin);
      },
    });

    auth = createFyraEmbedAuthController({
      bridge,
      appId: "fyraoffice",
      async loadConfig() {
        await configGate;
        bridge.addAllowedOrigins(["https://fyrax.bimcc.com"]);
      },
      async exchangeTicket(ticket, ctx) {
        exchangedTickets.push({ ticket, reason: ctx.reason, workspaceId: ctx.workspaceId });
        return { userId: "u-alice", workspaceId: ctx.workspaceId || "ws-1" };
      },
      onFatalAuthError(info) {
        fatalErrors.push(info);
      },
    });

    // 1. Start bootstrap with urlTicket = "T1" (synchronously reserves "T1" before awaiting loadConfig)
    const bootstrapPromise = auth.bootstrap({ urlTicket: "T1" });
    assert.equal(auth.getState().phase, "bootstrapping");

    // 2. Immediately sendReady() and have host immediately reply with a ticketless fyra:mfe:context
    //    WHILE loadConfig() is still pending!
    bridge.sendReady();
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "",
      workspaceId: "ws-1",
      tenantId: "tenant-1",
      theme: "light",
    });

    // Give microtasks a chance to flush; ZERO refresh-ticket requests must have been sent!
    await new Promise((r) => setTimeout(r, 15));
    const refreshMsgsBefore = env.postedToParent.filter(
      (p) => p.msg.type === "fyra:mfe:action" && p.msg.action === "refresh-ticket"
    );
    assert.equal(refreshMsgsBefore.length, 0);

    // 3. Finish async loadConfig() -> exchanges T1 strictly once
    releaseConfig();
    const session = await bootstrapPromise;

    assert.deepEqual(session, { userId: "u-alice", workspaceId: "ws-1" });
    assert.equal(auth.getState().phase, "authenticated");
    assert.equal(auth.getState().activeWorkspaceId, "ws-1");
    assert.equal(auth.getState().hostOrigin, "https://fyrax.bimcc.com");
    assert.equal(auth.hasConsumedTicket("T1"), true);

    assert.equal(exchangedTickets.length, 1);
    assert.equal(exchangedTickets[0].ticket, "T1");
    assert.equal(exchangedTickets[0].reason, "url_ticket");

    const allRefreshMsgs = env.postedToParent.filter(
      (p) =>
        (p.msg.type === "fyra:mfe:action" && p.msg.action === "refresh-ticket") ||
        p.msg.type === "fyrax:request-embed-ticket"
    );
    const allErrorMsgs = env.postedToParent.filter((p) => p.msg.type === "fyrax:embed-error");
    assert.equal(allRefreshMsgs.length, 0);
    assert.equal(allErrorMsgs.length, 0);
    assert.equal(fatalErrors.length, 0);

    auth.destroy();
    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraEmbedAuthController superseded operation abort never triggers onFatalAuthError or emitEmbedError", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const fatalErrors = [];
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext() {},
    });

    // Lock trustedParentOrigin
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "light",
      workspaceId: "ws-1",
    });

    let op1SignalRef = null;
    let op1ExchangeStarted;
    const op1StartedGate = new Promise((resolve) => {
      op1ExchangeStarted = resolve;
    });

    const auth = createFyraEmbedAuthController({
      bridge,
      async requestTicket({ workspaceId }) {
        return { ticket: workspaceId === "ws-2" ? "tk_ws2" : "tk_ws1" };
      },
      async exchangeTicket(ticket, ctx) {
        if (ticket === "tk_ws1") {
          op1SignalRef = ctx.signal;
          op1ExchangeStarted();
          return await new Promise((_, reject) => {
            ctx.signal.addEventListener("abort", () => {
              // Simulate a backend/proxy HTTP 499 error that does NOT contain "aborted"
              reject(new Error("HTTP 499 Client Closed Request"));
            });
          });
        }
        return { userId: "u-alice", workspaceId: "ws-2" };
      },
      onFatalAuthError(info) {
        fatalErrors.push(info);
      },
    });

    // Start op1 (unauthorized refresh on ws-1)
    const op1Promise = auth.refreshSession({ reason: "unauthorized", workspaceId: "ws-1" });
    await op1StartedGate;

    // Supersede op1 with op2 (workspace_switch to ws-2) — replaces the active controller!
    const op2Session = await auth.refreshSession({
      reason: "workspace_switch",
      workspaceId: "ws-2",
    });
    const op1Session = await op1Promise;

    assert.equal(op1SignalRef?.aborted, true);
    assert.equal(op1Session, null);
    assert.deepEqual(op2Session, { userId: "u-alice", workspaceId: "ws-2" });
    assert.equal(auth.getState().phase, "authenticated");
    assert.equal(auth.getState().activeWorkspaceId, "ws-2");

    // ZERO fatal errors and ZERO fyrax:embed-error messages even though op1 threw HTTP 499!
    assert.equal(fatalErrors.length, 0);
    assert.equal(
      env.postedToParent.filter((p) => p.msg.type === "fyrax:embed-error").length,
      0
    );

    // destroy() while an operation is in flight also suppresses errors cleanly
    const inFlightBeforeDestroy = auth.refreshSession({
      reason: "workspace_switch",
      workspaceId: "ws-1",
      ticket: "tk_destroy_test",
    });
    auth.destroy();
    assert.equal(await inFlightBeforeDestroy, null);
    assert.equal(fatalErrors.length, 0);
    assert.equal(
      env.postedToParent.filter((p) => p.msg.type === "fyrax:embed-error").length,
      0
    );

    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraEmbedAuthController dedupes same single-use ticket delivered in BOTH fyra:mfe:context and fyra:mfe:ack, and bounds FIFO deduper to 64", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const exchanged = [];
    let auth = null;
    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onContext(ctx, origin) {
        return auth.handleHostContext(ctx, origin);
      },
    });

    auth = createFyraEmbedAuthController({
      bridge,
      async exchangeTicket(ticket) {
        exchanged.push(ticket);
        await new Promise((r) => setTimeout(r, 10));
        return { userId: "u-dedupe", ticket, workspaceId: "ws-1" };
      },
    });

    // Lock host origin
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "light",
      workspaceId: "ws-1",
    });

    // Order A: fyra:mfe:context arrives FIRST with T_DUP_A, then fyra:mfe:ack arrives with SAME T_DUP_A
    const refreshA = auth.refreshSession({ reason: "unauthorized" });
    const reqA = env.postedToParent.at(-1).msg;
    assert.equal(reqA.action, "refresh-ticket");

    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "T_DUP_A",
      workspaceId: "ws-1",
      theme: "light",
    });
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: reqA.requestId,
      ok: true,
      result: { ticket: "T_DUP_A" },
    });
    const sessionA = await refreshA;
    assert.equal(sessionA?.ticket, "T_DUP_A");
    assert.deepEqual(exchanged, ["T_DUP_A"]);

    // Order B: fyra:mfe:ack arrives FIRST with T_DUP_B, then fyra:mfe:context arrives with SAME T_DUP_B
    const refreshB = auth.refreshSession({ reason: "manual" });
    const reqB = env.postedToParent.at(-1).msg;
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: reqB.requestId,
      ok: true,
      result: { ticket: "T_DUP_B" },
    });
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "T_DUP_B",
      workspaceId: "ws-1",
      theme: "light",
    });
    const sessionB = await refreshB;
    assert.equal(sessionB?.ticket, "T_DUP_B");
    assert.deepEqual(exchanged, ["T_DUP_A", "T_DUP_B"]);

    // Bounded FIFO deduper (max 64): push 64 distinct tickets, verify eviction on 65th
    const fifoAuth = createFyraEmbedAuthController({
      isEmbedded: false,
      async exchangeTicket(ticket) {
        return { ticket };
      },
    });
    for (let i = 1; i <= 64; i += 1) {
      await fifoAuth.handleHostContext(
        {
          ticket: `tk_${i}`,
          clientId: "c",
          moduleKey: "m",
          tenantId: "t",
          tenantCode: "tc",
          workspaceId: "ws-1",
          theme: "light",
          locale: "zh-CN",
          verifyEndpoint: "",
        },
        "https://fyrax.bimcc.com"
      );
    }
    assert.equal(fifoAuth.hasConsumedTicket("tk_1"), true);
    assert.equal(fifoAuth.hasConsumedTicket("tk_64"), true);

    await fifoAuth.handleHostContext(
      {
        ticket: "tk_65",
        clientId: "c",
        moduleKey: "m",
        tenantId: "t",
        tenantCode: "tc",
        workspaceId: "ws-1",
        theme: "light",
        locale: "zh-CN",
        verifyEndpoint: "",
      },
      "https://fyrax.bimcc.com"
    );
    assert.equal(fifoAuth.hasConsumedTicket("tk_1"), false, "Expected oldest ticket tk_1 to be FIFO-evicted");
    assert.equal(fifoAuth.hasConsumedTicket("tk_2"), true);
    assert.equal(fifoAuth.hasConsumedTicket("tk_65"), true);

    fifoAuth.destroy();
    auth.destroy();
    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraEmbedAuthController workspace switch re-binds when clean and defers when isDirty() is true", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    let dirty = true;
    const deferred = [];
    const exchanges = [];
    let auth = null;

    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onContext(ctx, origin) {
        return auth.handleHostContext(ctx, origin);
      },
    });

    auth = createFyraEmbedAuthController({
      bridge,
      isDirty: () => dirty,
      onDeferredWorkspaceSwitch(ctx, origin) {
        deferred.push({ workspaceId: ctx.workspaceId, ticket: ctx.ticket, origin });
      },
      async exchangeTicket(ticket, ctx) {
        exchanges.push({ ticket, reason: ctx.reason, workspaceId: ctx.workspaceId });
        return { userId: "u-alice", workspaceId: ctx.workspaceId || "ws-1" };
      },
    });

    // Establish initial authenticated session in ws-1
    await auth.bootstrap({ urlTicket: "tk_init_ws1", workspaceId: "ws-1" });
    assert.equal(auth.getState().activeWorkspaceId, "ws-1");

    // 1. Dirty workspace switch -> deferred, ticket NOT exchanged and NOT marked consumed
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      workspaceId: "ws-2",
      ticket: "tk_ws2_deferred",
      theme: "light",
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(deferred.length, 1);
    assert.deepEqual(deferred[0], {
      workspaceId: "ws-2",
      ticket: "tk_ws2_deferred",
      origin: "https://fyrax.bimcc.com",
    });
    assert.equal(auth.getState().activeWorkspaceId, "ws-1");
    assert.equal(auth.hasConsumedTicket("tk_ws2_deferred"), false);
    assert.equal(exchanges.length, 1);

    // 2. Clean workspace switch WITH ticket -> exchanges directly without extra RPC
    dirty = false;
    const countBeforeDirect = env.postedToParent.length;
    await auth.handleHostContext(
      {
        ticket: "tk_ws2_deferred",
        clientId: "c",
        moduleKey: "m",
        tenantId: "t",
        tenantCode: "tc",
        workspaceId: "ws-2",
        theme: "light",
        locale: "zh-CN",
        verifyEndpoint: "",
      },
      "https://fyrax.bimcc.com"
    );
    assert.equal(auth.getState().activeWorkspaceId, "ws-2");
    assert.equal(exchanges.length, 2);
    assert.equal(exchanges[1].reason, "workspace_switch");
    assert.equal(exchanges[1].ticket, "tk_ws2_deferred");
    assert.equal(env.postedToParent.length, countBeforeDirect);

    // 3. Clean workspace switch WITHOUT ticket -> calls requestRefreshTicket({ workspaceId: "ws-3" })
    const switchPromise = auth.handleHostContext(
      {
        ticket: "",
        clientId: "c",
        moduleKey: "m",
        tenantId: "t",
        tenantCode: "tc",
        workspaceId: "ws-3",
        theme: "light",
        locale: "zh-CN",
        verifyEndpoint: "",
      },
      "https://fyrax.bimcc.com"
    );
    const refreshReq = env.postedToParent.at(-1).msg;
    assert.equal(refreshReq.action, "refresh-ticket");
    assert.equal(refreshReq.payload.workspaceId, "ws-3");
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:ack",
      requestId: refreshReq.requestId,
      ok: true,
      result: { ticket: "tk_ws3_rpc" },
    });
    const ws3Session = await switchPromise;
    assert.equal(ws3Session?.workspaceId, "ws-3");
    assert.equal(auth.getState().activeWorkspaceId, "ws-3");
    assert.equal(exchanges.length, 3);
    assert.equal(exchanges[2].ticket, "tk_ws3_rpc");

    auth.destroy();
    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraEmbedAuthController single-flight coalescing, failure cooldown + force bypass, and bootstrap priority order", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    let clock = 10_000;
    let ticketRequests = 0;
    let shouldFailTicket = false;
    const fatalErrors = [];

    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onInitContext() {},
    });
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      theme: "light",
      workspaceId: "ws-1",
    });

    const auth = createFyraEmbedAuthController({
      bridge,
      refreshCooldownMs: 5_000,
      now: () => clock,
      async requestTicket({ workspaceId }) {
        ticketRequests += 1;
        await new Promise((r) => setTimeout(r, 15));
        if (shouldFailTicket) {
          throw Object.assign(new Error("Host unavailable"), { code: "host_unavailable" });
        }
        return { ticket: `tk_sf_${ticketRequests}_${workspaceId || "default"}` };
      },
      async exchangeTicket(ticket, ctx) {
        return { userId: "u-sf", ticket, workspaceId: ctx.workspaceId || "ws-1" };
      },
      onFatalAuthError(info) {
        fatalErrors.push(info);
      },
    });

    // 1. 3 concurrent 401 refreshes coalesce into a single ticket RPC + exchange
    const [s1, s2, s3] = await Promise.all([
      auth.refreshSession({ reason: "unauthorized" }),
      auth.refreshSession({ reason: "unauthorized" }),
      auth.refreshSession({ reason: "manual" }),
    ]);
    assert.equal(ticketRequests, 1);
    assert.deepEqual(s1, s2);
    assert.deepEqual(s2, s3);

    // 2. Failure starts cooldown; non-forced 401 retry is suppressed, manual/workspace_switch/force bypasses
    shouldFailTicket = true;
    const failedRes = await auth.refreshSession({ reason: "unauthorized" });
    assert.equal(failedRes, null);
    assert.equal(ticketRequests, 2);
    assert.equal(auth.getState().phase, "error");
    assert.equal(fatalErrors.length, 1);
    assert.equal(fatalErrors[0].code, "host_unavailable");
    assert.equal(env.postedToParent.at(-1).msg.type, "fyrax:embed-error");
    assert.equal(env.postedToParent.at(-1).msg.code, "host_unavailable");

    // Within cooldown window (clock = 11_000): non-forced unauthorized refresh is suppressed!
    clock = 11_000;
    shouldFailTicket = false;
    const suppressed = await auth.refreshSession({ reason: "unauthorized" });
    assert.equal(suppressed, null);
    assert.equal(ticketRequests, 2);

    // Manual refresh bypasses cooldown!
    const manualRes = await auth.refreshSession({ reason: "manual" });
    assert.equal(manualRes?.userId, "u-sf");
    assert.equal(ticketRequests, 3);
    assert.equal(auth.getState().phase, "authenticated");

    // Trigger another failure and verify advancing clock past cooldown re-enables non-forced refresh
    shouldFailTicket = true;
    await auth.refreshSession({ reason: "unauthorized" });
    assert.equal(ticketRequests, 4);
    clock += 5_001;
    shouldFailTicket = false;
    const afterCooldown = await auth.refreshSession({ reason: "unauthorized" });
    assert.equal(afterCooldown?.userId, "u-sf");
    assert.equal(ticketRequests, 5);

    // 3. Bootstrap priority: oidcCallback > urlTicket > restore > embedded bootstrap refresh
    const calls = [];
    const prioAuth = createFyraEmbedAuthController({
      bridge,
      async exchangeTicket(ticket) {
        calls.push(`exchange:${ticket}`);
        return { via: "ticket" };
      },
      async requestTicket() {
        calls.push("requestTicket");
        return { ticket: "tk_fallback" };
      },
    });
    const oidcRes = await prioAuth.bootstrap({
      urlTicket: "tk_ignored",
      oidcCallback: async () => {
        calls.push("oidc");
        return { via: "oidc" };
      },
      restore: async () => {
        calls.push("restore");
        return { via: "restore" };
      },
    });
    assert.deepEqual(oidcRes, { via: "oidc" });
    assert.deepEqual(calls, ["oidc"]);

    const restoreCalls = [];
    const restoreAuth = createFyraEmbedAuthController({
      bridge,
      async exchangeTicket(ticket) {
        restoreCalls.push(`exchange:${ticket}`);
        return { via: "ticket" };
      },
      async requestTicket() {
        restoreCalls.push("requestTicket");
        return { ticket: "tk_bootstrap" };
      },
    });
    const restoreRes = await restoreAuth.bootstrap({
      restore: async () => {
        restoreCalls.push("restore");
        return null;
      },
    });
    assert.deepEqual(restoreRes, { via: "ticket" });
    assert.deepEqual(restoreCalls, ["restore", "requestTicket", "exchange:tk_bootstrap"]);

    prioAuth.destroy();
    restoreAuth.destroy();
    auth.destroy();
    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("createFyraEmbedBridge & createFyraEmbedAuthController handle fyra:mfe:event session.logout (event or topic) and clear session cleanly", async () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const bridgeLogoutEvents = [];
    const controllerLogoutEvents = [];

    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onSessionLogout(payload, origin) {
        bridgeLogoutEvents.push({ payload, origin });
      },
    });

    const auth = createFyraEmbedAuthController({
      bridge,
      async exchangeTicket(ticket) {
        return { userId: "u-alice", workspaceId: "ws-1", ticket };
      },
      onSessionLogout(payload, origin) {
        controllerLogoutEvents.push({ payload, origin });
      },
    });

    // Establish authenticated session first
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_initial_session",
      workspaceId: "ws-1",
      theme: "light",
    });
    await auth.handleHostContext(bridge.getContext(), "https://fyrax.bimcc.com");
    assert.equal(auth.getState().phase, "authenticated");
    assert.equal(auth.getState().session.userId, "u-alice");

    // 1. Broadcast session.logout using `event: "session.logout"`
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:event",
      event: "session.logout",
      payload: { reason: "user_signed_out" },
    });

    assert.equal(auth.getState().phase, "unauthenticated");
    assert.equal(auth.getState().session, null);
    assert.equal(auth.getState().activeWorkspaceId, null);
    assert.equal(bridge.getContext()?.ticket, "");
    assert.equal(bridgeLogoutEvents.length, 1);
    assert.deepEqual(bridgeLogoutEvents[0], {
      payload: { reason: "user_signed_out" },
      origin: "https://fyrax.bimcc.com",
    });
    assert.equal(controllerLogoutEvents.length, 1);
    assert.deepEqual(controllerLogoutEvents[0], {
      payload: { reason: "user_signed_out" },
      origin: "https://fyrax.bimcc.com",
    });

    // 2. Also works with canonical `topic: "session.logout"`
    auth.setSession({ userId: "u-bob", workspaceId: "ws-2" });
    assert.equal(auth.getState().phase, "authenticated");
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:event",
      topic: "session.logout",
      payload: { reason: "session_revoked" },
    });
    assert.equal(auth.getState().phase, "unauthenticated");
    assert.equal(auth.getState().session, null);
    assert.equal(controllerLogoutEvents.length, 2);

    // 3. Untrusted origin logout broadcast is strictly ignored
    auth.setSession({ userId: "u-bob", workspaceId: "ws-2" });
    env.mockWindow.dispatchMessage("https://evil.invalid", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:event",
      event: "session.logout",
      payload: { reason: "spoofed" },
    });
    assert.equal(auth.getState().phase, "authenticated");
    assert.equal(controllerLogoutEvents.length, 2);

    auth.destroy();
    bridge.destroy();
  } finally {
    env.restore();
  }
});

test("MFE_THEME_CHANGE unwraps nested payload.theme, avoids clobbering dark mode when theme is omitted, and initial fyra:mfe:context fires onThemeChange", () => {
  const env = installMockWindow({ embeddedIframe: true });
  try {
    const themeEvents = [];
    const localeEvents = [];
    const tokenEvents = [];

    const bridge = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com", "dsh-app://app"],
      onThemeChange(theme, origin, accentColor) {
        themeEvents.push({ theme, origin, accentColor });
      },
      onLocaleChange(locale, origin) {
        localeEvents.push({ locale, origin });
      },
      onThemeTokensChange(payload, origin) {
        tokenEvents.push({ payload, origin });
      },
    });

    // 1. MFE_THEME_CHANGE with only locale (no theme and no prior latestContext) must NOT fabricate 'light'
    env.mockWindow.dispatchMessage("dsh-app://app", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      locale: "zh-CN",
    });
    assert.equal(themeEvents.length, 0);
    assert.deepEqual(localeEvents, [{ locale: "zh-CN", origin: "dsh-app://app" }]);

    // 2. MFE_THEME_CHANGE with nested payload: { theme: 'dark' } (no top-level theme) sets 'dark' (never clobbers to 'light')
    env.mockWindow.dispatchMessage("dsh-app://app", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      payload: {
        theme: "dark",
        paletteId: "ocean",
        accentColor: "#0EA5E9",
        themeTokens: { "--fyra-accent": "#0EA5E9" },
      },
    });
    assert.equal(themeEvents.length, 1);
    assert.deepEqual(themeEvents[0], {
      theme: "dark",
      origin: "dsh-app://app",
      accentColor: "#0EA5E9",
    });
    assert.equal(tokenEvents.length, 1);
    assert.equal(tokenEvents[0].payload.theme, "dark");
    assert.equal(tokenEvents[0].payload.paletteId, "ocean");

    // 3. Subsequent MFE_THEME_CHANGE with nested payload lacking theme (only locale) must NOT clobber dark mode to 'light'
    env.mockWindow.dispatchMessage("dsh-app://app", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      payload: {
        locale: "en-US",
      },
    });
    assert.equal(themeEvents.length, 1);
    assert.deepEqual(localeEvents[1], { locale: "en-US", origin: "dsh-app://app" });

    bridge.destroy();

    // 4. Fresh bridge: initial fyra:mfe:context with theme: 'dark' invokes onThemeChange('dark', ...)
    const initialThemeEvents = [];
    const bridge2 = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyrax.bimcc.com"],
      onThemeChange(theme, origin, accentColor) {
        initialThemeEvents.push({ theme, origin, accentColor });
      },
    });

    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "fyra:mfe:context",
      ticket: "tk_dark_init",
      theme: "dark",
      accentColor: "#6366F1",
    });
    assert.deepEqual(initialThemeEvents, [
      {
        theme: "dark",
        origin: "https://fyrax.bimcc.com",
        accentColor: "#6366F1",
      },
    ]);
    assert.equal(bridge2.getContext()?.theme, "dark");

    // 5. After dark context is established, locale-only MFE_THEME_CHANGE preserves latestContext.theme === 'dark' and does not clobber to 'light'
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      locale: "en-US",
    });
    assert.equal(bridge2.getContext()?.theme, "dark");
    assert.equal(initialThemeEvents.length, 1);

    // 6. Nested payload MFE_THEME_CHANGE switching to 'light' updates latestContext and fires callback
    env.mockWindow.dispatchMessage("https://fyrax.bimcc.com", {
      protocol: FYRA_MFE_PROTOCOL,
      type: "MFE_THEME_CHANGE",
      payload: {
        theme: "light",
      },
    });
    assert.equal(bridge2.getContext()?.theme, "light");
    assert.equal(initialThemeEvents.length, 2);
    assert.equal(initialThemeEvents[1].theme, "light");

    bridge2.destroy();
  } finally {
    env.restore();
  }
});
