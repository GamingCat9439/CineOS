import requireService from "../desktop/service.cjs";
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createService, allowed } from "../desktop/service.cjs";
test("service navigation stays on authorized HTTPS origins", () => {
  assert(allowed("crunchyroll", "https://www.crunchyroll.com/"));
  for (const url of [
    "http://crunchyroll.com",
    "https://crunchyroll.com.bad.example",
    "https://user@crunchyroll.com",
    "file:///c:/",
    "https://netflix.com",
    "javascript:alert(1)",
  ])
    assert(!allowed("crunchyroll", url));
});
test("native service lifecycle with view doubles", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const win = new EventEmitter(),
    uploads = [],
    inputs = [],
    children = [];
  Object.assign(win, {
    webContents: { send: (...args) => uploads.push(args), focus() {} },
    isFocused: () => true,
    isDestroyed: () => false,
    getContentSize: () => [1920, 1080],
    contentView: {
      addChildView: (v) => children.push(v),
      removeChildView: (v) => children.splice(children.indexOf(v), 1),
    },
  });
  const session = new EventEmitter();
  Object.assign(session, {
    setPermissionRequestHandler() {},
    setPermissionCheckHandler() {},
  });
  const wc = new EventEmitter();
  Object.assign(wc, {
    session,
    setWindowOpenHandler: (fn) => (wc.popup = fn),
    focus() {},
    isDestroyed: () => false,
    sendInputEvent: (e) => inputs.push(e),
    close: () => (wc.closed = true),
    loadURL: async (url) => (wc.url = url),
  });
  class View {
    setBackgroundColor() {}
    setBounds(b) {
      this.bounds = b;
    }
    setVisible(v) {
      this.visible = v;
    }
    setBorderRadius() {}
  }
  class WebContentsView extends View {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = wc;
    }
  }
  const s = createService(win, "crunchyroll", "https://www.crunchyroll.com", {
    View,
    WebContentsView,
  });
  try {
    assert.equal(wc.url, "https://www.crunchyroll.com");
    const prefs = children[0].options.webPreferences;
    assert.equal(prefs.nodeIntegration, false);
    assert(prefs.sandbox && prefs.contextIsolation && prefs.webSecurity);
    assert.equal(prefs.partition, "persist:cine-crunchyroll");
    assert.equal(prefs.preload, undefined);
    assert.equal(children[0].bounds.y, 84);
    t.mock.timers.tick(9999);
    assert.equal(children[0].bounds.y, 84);
    t.mock.timers.tick(1);
    assert.equal(children[0].bounds.y, 0);
    assert.equal(children[0].bounds.height, 1080);
    wc.emit("before-mouse-event", {}, { type: "mouseMove" });
    assert.equal(children[0].bounds.y, 84);
    t.mock.timers.tick(9999);
    wc.emit("before-input-event", {}, { type: "keyDown", key: "ArrowRight" });
    t.mock.timers.tick(2);
    assert.equal(children[0].bounds.y, 84);
    t.mock.timers.tick(9998);
    assert.equal(children[0].bounds.y, 0);
    s.command("move", 0, 0);
    inputs.length = 0;
    assert.equal(children[0].bounds.y, 84);
    wc.emit("enter-html-full-screen");
    assert.equal(children[0].bounds.y, 0);
    wc.emit("leave-html-full-screen");
    assert.equal(children[0].bounds.y, 84);
    assert.equal(wc.popup().action, "deny");
    let blocked = false;
    wc.emit("will-navigate", {
      url: "file:///test",
      preventDefault: () => (blocked = true),
    });
    assert(blocked);
    s.command("move", 0.01, 0.01);
    s.command("a");
    assert.deepEqual(
      inputs.map((i) => i.type),
      ["mouseMove", "mouseDown", "mouseUp"],
    );
    s.command("rb");
    assert.equal(inputs.at(-1).keyCode, "Tab");
    s.command("hide");
    s.command("x");
    assert.equal(inputs.length, 5);
    s.command("show");
    s.command("x");
    assert.equal(inputs.at(-1).keyCode, "Space");
    assert.throws(() => s.command("move", 1, 0));
    assert.throws(() => s.command("arbitrary"));
  } finally {
    s.close();
  }
  assert(wc.closed);
  assert.equal(children.length, 0);
  assert.equal(win.listenerCount("resize"), 0);
});
test("YouTube TV profile is set before navigation and stays out of account traffic", () => {
  const { tvAgent, tvRoute } = requireService;
  const tv = "https://www.youtube.com/tv";
  assert(tvRoute(tv + "#/browse"));
  assert(!tvRoute("https://www.youtube.com/tvother"));
  const win = new EventEmitter(),
    wc = new EventEmitter(),
    session = new EventEmitter();
  const navigations = [],
    inputs = [],
    events = [];
  let agent = "Desktop",
    hook;
  Object.assign(win, {
    webContents: { send: (...a) => events.push(a), focus() {} },
    contentView: { addChildView() {}, removeChildView() {} },
    getContentSize: () => [1280, 720],
    isFocused: () => true,
    isDestroyed: () => false,
  });
  Object.assign(session, {
    webRequest: { onBeforeSendHeaders: (fn) => (hook = fn) },
    setPermissionRequestHandler() {},
    setPermissionCheckHandler() {},
  });
  Object.assign(wc, {
    session,
    setWindowOpenHandler() {},
    getUserAgent: () => agent,
    setUserAgent: (value) => (agent = value),
    loadURL: async (url) => navigations.push([url, agent]),
    focus() {},
    isDestroyed: () => false,
    close() {},
    sendInputEvent: (e) => inputs.push(e),
  });
  class View {
    setBackgroundColor() {}
    setBounds() {}
    setVisible() {}
    setBorderRadius() {}
  }
  class WebContentsView extends View {
    webContents = wc;
  }
  const service = createService(win, "youtube", tv, { WebContentsView, View });
  function header(url, ua) {
    let output;
    hook(
      { url, resourceType: "mainFrame", requestHeaders: { "User-Agent": ua } },
      (data) => (output = data.requestHeaders["User-Agent"]),
    );
    return output;
  }
  try {
    assert.deepEqual(navigations[0], [tv, tvAgent]);
    assert.match(tvAgent, /SMART-TV/);
    assert.equal(header(tv, "Desktop"), tvAgent);
    assert.equal(header("https://accounts.google.com/", tvAgent), "Desktop");
    wc.emit("did-navigate", {}, tv);
    assert.equal(events.at(-1).at(-1), "tv");
    service.command("back");
    assert.equal(inputs.at(-1).keyCode, "Escape");
    wc.emit("will-navigate", { url: "https://accounts.google.com/" });
    assert.equal(agent, "Desktop");
    service.command("desktop");
    assert.deepEqual(navigations.at(-1), [
      "https://www.youtube.com/",
      "Desktop",
    ]);
    assert.equal(header(tv, "Desktop"), "Desktop");
    service.command("tv");
    assert.deepEqual(navigations.at(-1), [tv, tvAgent]);
    wc.emit("did-navigate", {}, "https://www.youtube.com/");
    assert.equal(events.at(-1).at(-1), "web");
  } finally {
    service.close();
  }
  assert.equal(hook, null);
});
