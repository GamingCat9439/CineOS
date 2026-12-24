const fs = require("node:fs/promises"),
  path = require("node:path"),
  crypto = require("node:crypto");
function web(value) {
  const u = new URL(value);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    value.length > 2048
  )
    throw Error("Use an HTTP or HTTPS address without credentials.");
  return u.href;
}
function identify(file) {
  const raw = path.parse(file).name.replace(/[._]+/g, " ").trim();
  const ep = /\bS(\d{1,2})E(\d{1,3})\b/i.exec(raw);
  const year = raw.match(/\b(19\d\d|20\d\d)\b/)?.[0];
  const title =
    raw.split(/\s+[(\[]?(?:19\d\d|20\d\d|1080p|720p|2160p|S\d+E\d+)\b/i)[0] ||
    raw;
  return {
    title: ep ? title + " · " + ep[0].toUpperCase() : title,
    year,
    kind: ep ? "Episode" : "Movie",
    series: ep ? title : undefined,
  };
}
async function scan(folders) {
  const items = [],
    files = new Map(),
    errors = [];
  async function visit(root) {
    let entries;
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      errors.push(root);
      return;
    }
    const names = new Set(entries.filter((x) => x.isFile()).map((x) => x.name));
    for (const e of entries) {
      const file = path.join(root, e.name);
      if (e.isDirectory()) {
        await visit(file);
        continue;
      }
      if (
        !e.isFile() ||
        !/[.](mp4|m4v|mkv|avi|mov|webm|ogv|mp3|wav|flac|ogg)$/i.test(file)
      )
        continue;
      const id = crypto.createHash("sha256").update(file).digest("hex");
      if (files.has(id)) continue;
      const base = path.parse(e.name).name;
      const info = await fs.stat(file).catch(() => null);
      if (!info) continue;
      files.set(id, file);
      const side = (key, choices) => {
        const found = choices.find((n) => names.has(n));
        if (found) {
          files.set(key + id, path.join(root, found));
          return "cine://local/" + key + id;
        }
      };
      items.push({
        ...identify(file),
        id,
        created: info.birthtimeMs,
        art: side("poster", [
          base + ".jpg",
          base + ".png",
          "poster.jpg",
          "folder.jpg",
        ]),
        back: side("back", [base + "-fanart.jpg", "fanart.jpg"]),
        sub: side("sub", [base + ".vtt"]),
        src: "cine://local/" + id,
        description: e.name,
      });
    }
  }
  for (const folder of folders) await visit(folder);
  return { items, files, errors };
}
const auth = (device, token) =>
  'MediaBrowser Client="CineOS", Device="Windows", DeviceId="' +
  device +
  '", Version="0.3.0"' +
  (token ? ', Token="' + token + '"' : "");
async function api(server, route, body, method = body ? "POST" : "GET") {
  const r = await fetch(server.url + route, {
    method,
    signal: AbortSignal.timeout(16000),
    redirect: "error",
    headers: {
      Authorization: auth(server.device, server.token),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw Error(
      "Jellyfin unavailable. Check address, network and certificate.",
    );
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? "Sign-in failed or expired. Reconnect in Settings."
        : "Jellyfin returned " +
            r.status +
            ". Check permissions and media availability.",
    );
  return r.status === 204 ? null : r.json();
}
const valid = (id) => typeof id === "string" && /^[a-f0-9-]{1,64}$/i.test(id);
async function browse(s, parent) {
  const items = [];
  for (;;) {
    const q = new URLSearchParams({
      userId: s.user,
      recursive: String(!parent),
      fields: "Overview,DateCreated",
      limit: "250",
      startIndex: String(items.length),
      sortBy: parent ? "SortName" : "DateCreated",
      sortOrder: parent ? "Ascending" : "Descending",
    });
    if (parent) q.set("parentId", parent);
    else q.set("includeItemTypes", "Movie,Series,BoxSet,Episode");
    const page = await api(s, "/Items?" + q);
    if (!page.Items?.length) break;
    items.push(...page.Items);
    if (items.length >= page.TotalRecordCount || page.Items.length < 250) break;
  }
  return items
    .filter((x) => valid(x.Id))
    .map((x) => {
      const id = s.id + "_" + x.Id,
        root = "cine://server/" + id + "/";
      return {
        id,
        title:
          (x.SeriesName
            ? x.SeriesName +
              " · " +
              (x.ParentIndexNumber || 0) +
              "×" +
              x.IndexNumber +
              " · "
            : "") + x.Name,
        series: x.SeriesName,
        kind: x.Type,
        folder: x.IsFolder || ["Series", "Season", "BoxSet"].includes(x.Type),
        year: x.ProductionYear,
        description: x.Overview,
        created: Date.parse(x.DateCreated) || 0,
        art: x.ImageTags?.Primary ? root + "Primary" : undefined,
        back: x.BackdropImageTags?.length ? root + "Backdrop" : undefined,
        position: (x.UserData?.PlaybackPositionTicks || 0) / 1e7,
        duration: (x.RunTimeTicks || 0) / 1e7,
        watched: !!x.UserData?.Played,
        favorite: !!x.UserData?.IsFavorite,
      };
    });
}
module.exports = { web, scan, identify, api, browse, auth, valid };
