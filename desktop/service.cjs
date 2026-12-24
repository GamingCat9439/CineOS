// Service pages get a separate Chromium session. No preload, shared DOM or IPC bridge.
const domains = {
  netflix: ["netflix.com"],
  disney: ["disneyplus.com", "disney.com", "mydisney.com"],
  primevideo: [
    "primevideo.com",
    "amazon.com",
    "amazon.nl",
    "amazon.de",
    "amazon.co.uk",
  ],
  youtube: ["youtube.com", "accounts.google.com", "consent.google.com"],
  spotify: ["spotify.com", "accounts.google.com", "appleid.apple.com"],
  crunchyroll: ["crunchyroll.com"],
  appletv: ["apple.com"],
  max: ["hbomax.com", "max.com", "wbd.com"],
  twitch: ["twitch.tv"],
  plex: ["plex.tv", "accounts.google.com"],
};
function allowed(id, raw) {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      Object.hasOwn(domains, id) &&
      domains[id].some((d) => u.hostname === d || u.hostname.endsWith("." + d))
    );
  } catch {
    return false;
  }
}
// This generic TV layout hint does not claim a particular manufacturer or model.
const tvAgent =
  "Mozilla/5.0 (SMART-TV; Linux; SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36";
function tvRoute(raw) {
  try {
    const u = new URL(raw);
    return (
      u.origin === "https://www.youtube.com" &&
      (u.pathname === "/tv" || u.pathname.startsWith("/tv/"))
    );
  } catch {
    return false;
  }
}
const configured = new WeakSet();
function createService(win, id, origin, { WebContentsView, View }) {
  if (!allowed(id, origin)) throw Error("Unsupported service");
  const view = new WebContentsView({
    webPreferences: {
      partition: "persist:cine-" + id,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });
  const wc = view.webContents,
    ses = wc.session,
    dot = new View();
  const youtube = id === "youtube";
  const nativeAgent = youtube ? wc.getUserAgent() : "";
  let preferTV = youtube,
    usingTV = false;
  const desktop = "https://www.youtube.com/";
  function syncProfile(url) {
    if (!youtube) return;
    usingTV = preferTV && tvRoute(url);
    wc.setUserAgent(usingTV ? tvAgent : nativeAgent);
  }
  if (youtube) {
    // Cover the very first navigation and server redirects. Never send the TV hint to Google sign-in.
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = details.requestHeaders;
      if (
        details.resourceType === "mainFrame" &&
        preferTV &&
        tvRoute(details.url)
      ) {
        headers["User-Agent"] = tvAgent;
      } else if (
        new URL(details.url).hostname !== "www.youtube.com" &&
        headers["User-Agent"] === tvAgent
      ) {
        headers["User-Agent"] = nativeAgent;
      }
      callback({ requestHeaders: headers });
    });
  }
  if (!configured.has(ses)) {
    configured.add(ses);
    const permit = (p) => ["fullscreen", "mediaKeySystem"].includes(p);
    ses.setPermissionRequestHandler((_wc, p, cb) => cb(permit(p)));
    ses.setPermissionCheckHandler((_wc, p) => permit(p));
    ses.on("will-download", (e) => e.preventDefault());
  }
  let closed = false,
    visible = true,
    cinema = false,
    x = 0.5,
    y = 0.5,
    pointing = false,
    width = 1,
    height = 1,
    top = 0,
    timer,
    timeout;
  const tell = (event, detail = "") => {
    if (!closed && !win.isDestroyed())
      win.webContents.send("service-status", id, event, detail);
  };
  const guard = (e, url) => {
    if (!allowed(id, e.url || url)) {
      e.preventDefault();
      tell("blocked");
    } else syncProfile(e.url || url);
  };
  wc.on("will-navigate", guard);
  wc.on("will-redirect", (e, url, _inPlace, main) => {
    if (e.isMainFrame ?? main) guard(e, url);
  });
  wc.setWindowOpenHandler(() => {
    tell("blocked");
    return { action: "deny" };
  });
  wc.on("will-attach-webview", (e) => e.preventDefault());
  wc.on("did-navigate", (_e, url) => {
    if (allowed(id, url)) {
      syncProfile(url);
      tell("host", new URL(url).hostname);
      if (youtube) tell("profile", usingTV ? "tv" : "web");
    }
  });
  wc.on("did-fail-load", (_e, code, _desc, _url, main) => {
    if (main && code !== -3) tell("failed");
  });
  wc.on("render-process-gone", () => tell("failed"));
  wc.on("did-finish-load", () => {
    clearTimeout(timeout);
    tell("ready");
  });
  wc.on("enter-html-full-screen", () => {
    cinema = true;
    layout();
  });
  wc.on("leave-html-full-screen", () => {
    cinema = false;
    layout();
  });
  wc.on("before-input-event", (e, k) => {
    if (k.type !== "keyDown" || k.isAutoRepeat) return;
    if ((cinema || usingTV) && k.key === "Escape") return;
    if (k.key === "Escape" || k.key === "F10") {
      e.preventDefault();
      tell("menu");
    }
    if (k.key === "F11") {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  let barHidden = false,
    barTimer;
  function activity() {
    if (closed) return;
    clearTimeout(barTimer);
    if (barHidden) {
      barHidden = false;
      layout();
      tell("bar", "show");
    }
    if (!visible || cinema) return;
    barTimer = setTimeout(() => {
      if (closed || !visible || cinema) return;
      barHidden = true;
      layout();
      tell("bar", "hide");
    }, 10000);
    barTimer.unref?.();
  }
  function mouse(_event, input) {
    if (["mouseMove", "mouseDown", "mouseWheel"].includes(input.type))
      activity();
  }
  wc.on("before-mouse-event", mouse);
  wc.on("before-input-event", activity);
  win.webContents.on?.("before-mouse-event", mouse);
  wc.on("leave-html-full-screen", activity);
  const pos = () => ({
    x: Math.round(x * (width - 1)),
    y: Math.round(y * (height - 1)),
  });
  function layout() {
    const [w, h] = win.getContentSize();
    top = cinema || barHidden ? 0 : Math.max(50, Math.round(h * 0.078));
    width = w;
    height = Math.max(1, h - top);
    view.setBounds({ x: 0, y: top, width, height });
    const p = pos();
    dot.setBounds({ x: p.x - 8, y: top + p.y - 8, width: 16, height: 16 });
  }
  function hide() {
    clearTimeout(timer);
    dot.setVisible(false);
    pointing = false;
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(barTimer);
    win.webContents.removeListener?.("before-mouse-event", mouse);
    if (youtube) ses.webRequest.onBeforeSendHeaders(null);
    clearTimeout(timeout);
    clearTimeout(timer);
    win.webContents.removeListener?.("did-start-loading", close);
    win.removeListener("resize", layout);
    win.removeListener("close", close);
    win.contentView.removeChildView(dot);
    win.contentView.removeChildView(view);
    if (!wc.isDestroyed()) wc.close({ waitForBeforeUnload: false });
    if (!win.isDestroyed()) win.webContents.focus();
  }
  function load() {
    clearTimeout(timeout);
    timeout = setTimeout(() => tell("slow"), 20000);
    const destination = youtube && !preferTV ? desktop : origin;
    syncProfile(destination);
    wc.loadURL(destination).catch((e) => {
      if (e.code !== "ERR_ABORTED") tell("failed");
    });
  }
  function command(key, dx, dy) {
    if (closed) return;
    if (key === "close") {
      close();
      return;
    }
    if (key === "show" || key === "hide") {
      visible = key === "show";
      activity();
      view.setVisible(visible);
      hide();
      if (visible) wc.focus();
      else win.webContents.focus();
      return;
    }
    if (youtube && (key === "tv" || key === "desktop")) {
      preferTV = key === "tv";
      hide();
      load();
      return;
    }
    if (key === "reload") {
      load();
      return;
    }
    if (!visible || !win.isFocused() || wc.isDestroyed()) return;
    activity();
    if (key === "back" && usingTV) key = "tvBack";
    if (key === "back") {
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
      else tell("exit");
      return;
    }
    if (key === "move") {
      if (![dx, dy].every((n) => Number.isFinite(n) && Math.abs(n) <= 0.12))
        throw Error("Invalid movement");
      x = Math.min(1, Math.max(0, x + dx));
      y = Math.min(1, Math.max(0, y + dy));
      const p = pos();
      dot.setBounds({ x: p.x - 8, y: top + p.y - 8, width: 16, height: 16 });
      pointing = true;
      dot.setVisible(true);
      clearTimeout(timer);
      timer = setTimeout(hide, 3200);
      wc.sendInputEvent({ type: "mouseMove", ...pos() });
      return;
    }
    wc.focus();
    if (key === "a" && pointing) {
      for (const type of ["mouseDown", "mouseUp"])
        wc.sendInputEvent({ type, ...pos(), button: "left", clickCount: 1 });
      return;
    }
    hide();
    const codes = {
      tvBack: "Escape",
      a: "Enter",
      x: "Space",
      up: "Up",
      down: "Down",
      left: "Left",
      right: "Right",
      lt: "PageUp",
      rt: "PageDown",
      lb: "Tab",
      rb: "Tab",
    };
    if (!Object.hasOwn(codes, key)) throw Error("Unknown control");
    for (const type of ["keyDown", "keyUp"])
      wc.sendInputEvent({
        type,
        keyCode: codes[key],
        modifiers: key === "lb" ? ["shift"] : [],
      });
  }
  dot.setBackgroundColor("#70ffdc");
  dot.setBorderRadius(8);
  dot.setVisible(false);
  view.setBackgroundColor("#080e17");
  win.contentView.addChildView(view);
  win.contentView.addChildView(dot);
  win.webContents.once?.("did-start-loading", close);
  win.on("resize", layout);
  win.on("close", close);
  layout();
  activity();
  load();
  return { command, close };
}
module.exports = { allowed, createService, tvAgent, tvRoute };
