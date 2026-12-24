const {
  app,
  protocol,
  ipcMain,
  net,
  BrowserWindow,
  dialog,
  shell,
  clipboard,
  safeStorage,
} = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url"),
  { randomUUID } = require("node:crypto");
const { watch } = require("chokidar");
const { web, api, browse, scan, valid, auth } = require("./library.cjs");
const index = path.join(__dirname, "../dist/index.html");
const database = path.join(app.getPath("userData"), "catalog.json");
let service;
const { createService } = require("./service.cjs");
const services = {
  netflix: "www.netflix.com",
  disney: "www.disneyplus.com",
  primevideo: "www.primevideo.com",
  youtube: "www.youtube.com/tv",
  crunchyroll: "www.crunchyroll.com",
  spotify: "open.spotify.com",
  appletv: "tv.apple.com",
  max: "www.hbomax.com",
  twitch: "www.twitch.tv",
  plex: "app.plex.tv",
  jellyfin: "jellyfin.org",
};
let win,
  watcher,
  timer,
  files = new Map(),
  generation = 0,
  limit = 96,
  used = 0;
const cache = new Map(),
  streams = new Map();
const db = fs.existsSync(database)
  ? JSON.parse(fs.readFileSync(database, "utf8"))
  : { device: randomUUID(), folders: [], servers: [], apps: [], images: {} };
function save() {
  fs.writeFileSync(database + ".tmp", JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(database + ".tmp", database);
}
function state() {
  return {
    folders: db.folders,
    apps: db.apps.map(({ id, title }) => ({ id, title })),
    servers: db.servers.map(({ id, url }) => ({ id, url })),
    images: Object.keys(db.images),
  };
}
function requireValid(value) {
  if (!value) throw Error("Invalid request or item no longer available.");
}
function server(id) {
  const s = db.servers.find((s) => s.id === id);
  requireValid(s);
  return {
    ...s,
    device: db.device,
    token: safeStorage.decryptString(Buffer.from(s.secret, "base64")),
  };
}
function resolve(key) {
  const [id, item] = key.split("_");
  requireValid(valid(item));
  return [server(id), item];
}
function monitor() {
  clearTimeout(timer);
  watcher?.close();
  if (db.folders.length)
    watcher = watch(db.folders, {
      ignoreInitial: true,
      followSymlinks: false,
      depth: 30,
      ignored: /(^|[/\\])\../,
    })
      .on("all", () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!win.isDestroyed()) win.webContents.send("library");
        }, 900);
      })
      .on("error", () => {});
}
function keep(key, data) {
  if (cache.has(key) || data.length > limit * 1048576) return;
  used += data.length;
  cache.set(key, data);
  while (used > limit * 1048576) {
    const first = cache.keys().next().value;
    used -= cache.get(first).length;
    cache.delete(first);
  }
}
async function media(request) {
  try {
    const u = new URL(request.url),
      [key, kind] = u.pathname.slice(1).split("/");
    if (u.host === "local") {
      const file = files.get(key) || db.images[key];
      requireValid(typeof file === "string");
      const response = await net.fetch(pathToFileURL(file).href, {
        headers: request.headers,
      });
      const headers = new Headers(response.headers);
      headers.set("Access-Control-Allow-Origin", "*");
      if (file.endsWith(".vtt")) headers.set("Content-Type", "text/vtt");
      return new Response(response.body, { headers, status: response.status });
    }
    const [s, item] = resolve(key);
    let route;
    if (["Primary", "Backdrop"].includes(kind))
      route =
        "/Items/" +
        item +
        "/Images/" +
        kind +
        "?maxWidth=" +
        (kind === "Primary" ? 680 : 2200);
    else {
      const grant = streams.get(kind);
      requireValid(grant?.key === key);
      route = grant.route;
    }
    const picture = route.startsWith("/Items");
    if (picture && cache.has(request.url))
      return new Response(cache.get(request.url), {
        headers: {
          "Content-Type": "image/jpeg",
          "Access-Control-Allow-Origin": "*",
        },
      });
    const headers = { Authorization: auth(s.device, s.token) };
    if (request.headers.has("Range"))
      headers.Range = request.headers.get("Range");
    const result = await fetch(s.url + route, {
      headers,
      redirect: "error",
      signal: request.signal,
    });
    const out = {
      "Content-Type": picture
        ? "image/jpeg"
        : route.endsWith(".vtt")
          ? "text/vtt"
          : result.headers.get("content-type") || "application/octet-stream",
      "Access-Control-Allow-Origin": "*",
    };
    for (const name of ["content-length", "content-range", "accept-ranges"])
      if (result.headers.has(name) && !result.headers.has("content-encoding"))
        out[name] = result.headers.get(name);
    if (picture && result.ok && Number(out["content-length"]) < 12582912) {
      const data = Buffer.from(await result.arrayBuffer());
      keep(request.url, data);
      return new Response(data, { headers: out });
    }
    return new Response(result.body, { headers: out, status: result.status });
  } catch {
    return new Response(null, { status: 404 });
  }
}
const tv = require("./tv.cjs").createTV({
  win: () => win,
  app,
  dialog,
  shell,
  db,
  save,
});
const handlers = {
  tv: (key, value) => tv.command(key, value),
  state,
  cache(n) {
    requireValid([0, 32, 96, 256].includes(n));
    limit = n;
    cache.clear();
    used = 0;
  },
  async scan() {
    const rev = ++generation;
    const result = await scan(db.folders);
    if (rev === generation) files = result.files;
    return { items: result.items, errors: result.errors };
  },
  async choose(what) {
    requireValid(["folder", "exe", "wallpaper", "poster"].includes(what));
    const {
      filePaths: [file],
    } = await dialog.showOpenDialog(win, {
      properties: [what === "folder" ? "openDirectory" : "openFile"],
      filters:
        what === "folder"
          ? []
          : [
              {
                name: what,
                extensions:
                  what === "exe" ? ["exe"] : ["png", "jpg", "jpeg", "webp"],
              },
            ],
    });
    if (!file) return;
    let id = randomUUID();
    if (what === "folder") {
      if (!db.folders.includes(file)) db.folders.push(file);
      monitor();
    } else if (what === "exe") {
      requireValid(/\.exe$/i.test(file));
      db.apps.push({ id, title: path.basename(file, ".exe"), file });
    } else {
      requireValid(/\.(png|jpe?g|webp)$/i.test(file));
      if (what === "wallpaper") id = "wallpaper";
      db.images[id] = file;
    }
    save();
    return id;
  },
  remove(id) {
    requireValid(typeof id === "string");
    db.folders = db.folders.filter((f) => f !== id);
    db.apps = db.apps.filter((x) => x.id !== id);
    db.servers = db.servers.filter((x) => x.id !== id);
    delete db.images[id];
    save();
    monitor();
    cache.clear();
    used = 0;
  },
  site(title, url) {
    requireValid(
      typeof title === "string" && title.trim() && title.length <= 80,
    );
    db.apps.push({ title, url: web(url), id: randomUUID() });
    save();
  },
  service(key, id, dx, dy) {
    if (key === "open") {
      requireValid(
        typeof id === "string" &&
          Object.hasOwn(services, id) &&
          id !== "jellyfin",
      );
      service?.close();
      service = createService(
        win,
        id,
        "https://" + services[id],
        require("electron"),
      );
      return;
    }
    requireValid(typeof key === "string");
    service?.command(key, dx, dy);
    if (key === "close") service = undefined;
  },
  async launch(id) {
    const x = db.apps.find((a) => a.id === id);
    if (x?.file) {
      const err = await shell.openPath(x.file);
      if (err) throw Error(err);
    } else {
      const url =
        x?.url ||
        (id === "youtube"
          ? "https://www.youtube.com/"
          : Object.hasOwn(services, id) && "https://" + services[id]);
      requireValid(url);
      await shell.openExternal(web(url));
    }
  },
  async fallback(id) {
    requireValid(valid(id) && files.has(id));
    const err = await shell.openPath(files.get(id));
    if (err) throw Error(err);
  },
  async connect(url, Username, Pw) {
    requireValid(
      [Username, Pw].every((v) => typeof v === "string" && v.length <= 512),
    );
    requireValid(safeStorage.isEncryptionAvailable());
    const base = new URL(web(url));
    requireValid(!base.search && !base.hash);
    const s = {
      id: randomUUID(),
      url: base.href.replace(/\/$/, ""),
      device: db.device,
    };
    const r = await api(s, "/Users/AuthenticateByName", { Username, Pw });
    requireValid(valid(r.User?.Id) && r.AccessToken);
    db.servers = db.servers.filter((v) => v.url !== s.url);
    db.servers.push({
      ...s,
      user: r.User.Id,
      secret: safeStorage.encryptString(r.AccessToken).toString("base64"),
    });
    save();
  },
  list(key) {
    if (valid(key)) return browse(server(key));
    const [s, id] = resolve(key);
    return browse(s, id);
  },
  async info(key, quality, audio) {
    const [s, id] = resolve(key);
    requireValid(
      [0, 2, 5, 10, 20].includes(quality) &&
        Number.isInteger(audio) &&
        audio >= -1 &&
        audio < 1000,
    );
    const r = await api(s, "/Items/" + id + "/PlaybackInfo", {
      UserId: s.user,
    });
    const source = r.MediaSources?.[0];
    requireValid(valid(source?.Id));
    const tracks = source.MediaStreams || [];
    const grant = (route) => {
      const tag = randomUUID();
      streams.set(tag, { key, route });
      while (streams.size > 500) streams.delete(streams.keys().next().value);
      return "cine://server/" + key + "/" + tag;
    };
    const q = new URLSearchParams({
      mediaSourceId: source.Id,
      deviceId: s.device,
      playSessionId: r.PlaySessionId || randomUUID(),
      static: String(!quality),
    });
    if (quality) {
      q.set("videoCodec", "h264");
      q.set("audioCodec", "aac");
      q.set("videoBitRate", String(quality * 1e6));
      q.set("enableAutoStreamCopy", "false");
      if (audio >= 0) q.set("audioStreamIndex", String(audio));
    }
    const options = (type) =>
      tracks
        .filter((t) => t.Type === type && Number.isInteger(t.Index))
        .map((t) => ({
          index: t.Index,
          label: t.DisplayTitle || t.Language || String(t.Index),
          src:
            type === "Subtitle" && t.IsTextSubtitleStream
              ? grant(
                  "/Videos/" +
                    id +
                    "/" +
                    source.Id +
                    "/Subtitles/" +
                    t.Index +
                    "/Stream.vtt",
                )
              : undefined,
        }));
    return {
      src: grant(
        "/Videos/" + id + "/stream" + (quality ? ".mp4" : "") + "?" + q,
      ),
      audio: options("Audio"),
      subs: options("Subtitle").filter((t) => t.src),
      session: q.get("playSessionId"),
      source: source.Id,
    };
  },
  flag(key, type, on) {
    const [s, id] = resolve(key);
    requireValid(
      ["favorite", "watched"].includes(type) && typeof on === "boolean",
    );
    return api(
      s,
      (type === "favorite" ? "/UserFavoriteItems/" : "/UserPlayedItems/") +
        id +
        "?userId=" +
        s.user,
      null,
      on ? "POST" : "DELETE",
    );
  },
  report(key, action, seconds, session, source, paused) {
    const [s, id] = resolve(key);
    requireValid(
      ["", "/Progress", "/Stopped"].includes(action) &&
        Number.isFinite(seconds) &&
        seconds >= 0 &&
        valid(session) &&
        valid(source),
    );
    return api(s, "/Sessions/Playing" + action, {
      ItemId: id,
      PositionTicks: Math.round(seconds * 1e7),
      PlaySessionId: session,
      MediaSourceId: source,
      IsPaused: !!paused,
      CanSeek: true,
    });
  },
  window(action) {
    switch (action) {
      case "full":
        win.setFullScreen(!win.isFullScreen());
        break;
      case "min":
        win.minimize();
        break;
      case "close":
        win.close();
        break;
      case "display":
      case "sound":
        return shell.openExternal("ms-settings:" + action);
      default:
        throw Error("Unknown action");
    }
  },
  paste: () => clipboard.readText().slice(0, 512),
  async theme(data) {
    if (data === null) {
      const r = await dialog.showOpenDialog(win, {
        filters: [{ name: "Theme", extensions: ["json"] }],
      });
      if (!r.canceled) {
        const file = r.filePaths[0];
        requireValid(fs.statSync(file).size < 16384);
        return JSON.parse(fs.readFileSync(file, "utf8"));
      }
    } else {
      requireValid(typeof data === "string" && data.length < 16384);
      const r = await dialog.showSaveDialog(win, {
        defaultPath: "CineOS.json",
        filters: [{ name: "Theme", extensions: ["json"] }],
      });
      if (r.filePath && /\.json$/i.test(r.filePath))
        fs.writeFileSync(r.filePath, data);
    }
  },
};
protocol.registerSchemesAsPrivileged([
  {
    scheme: "cine",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
app.whenReady().then(() => {
  protocol.handle("cine", media);
  win = new BrowserWindow({
    width: 1440,
    height: 810,
    minWidth: 900,
    minHeight: 540,
    backgroundColor: "#060b13",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) =>
    cb(false),
  );
  for (const [name, fn] of Object.entries(handlers))
    ipcMain.handle("cine:" + name, (e, ...args) => {
      requireValid(
        e.senderFrame === win.webContents.mainFrame &&
          e.senderFrame.url === pathToFileURL(index).href,
      );
      return fn(...args);
    });
  monitor();
  win.webContents.on("did-start-loading", () => tv.detach());
  win.loadFile(index);
});
app.on("window-all-closed", () => app.quit());
