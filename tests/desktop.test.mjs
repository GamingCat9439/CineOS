import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
test("desktop IPC with simulated Electron, catalog and Jellyfin transport", async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cine-handler-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const handlers = {},
    frame = { url: pathToFileURL("dist/index.html").href },
    calls = [];
  let full = false,
    media;
  class BrowserWindow {
    webContents = {
      mainFrame: frame,
      setWindowOpenHandler() {},
      on() {},
      session: { setPermissionRequestHandler() {} },
    };
    isFullScreen() {
      return full;
    }
    setFullScreen(value) {
      full = value;
    }
    loadFile() {}
  }
  const electron = {
    net: {},
    dialog: {},
    clipboard: {},
    BrowserWindow,
    app: { whenReady: () => Promise.resolve(), getPath: () => folder, on() {} },
    protocol: {
      registerSchemesAsPrivileged() {},
      handle: (_, fn) => (media = fn),
    },
    shell: { openExternal: (url) => calls.push(url) },
    ipcMain: {
      handle: (k, h) =>
        (handlers[k.slice(5)] = (...args) =>
          h({ senderFrame: frame }, ...args)),
    },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (text) => Buffer.from(text),
      decryptString: (data) => data.toString(),
    },
  };
  require.cache[require.resolve("electron")] = { exports: electron };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url, options.method, options.body]);
    if (url.endsWith("AuthenticateByName"))
      return Response.json({
        AccessToken: "fixture-token",
        User: { Id: "ab" },
      });
    assert.match(options.headers.Authorization, /fixture-token/);
    if (url.endsWith("PlaybackInfo"))
      return Response.json({
        MediaSources: [
          {
            Id: "cd",
            MediaStreams: [
              { Index: 1, Type: "Audio" },
              { Index: 2, Type: "Subtitle", IsTextSubtitleStream: true },
            ],
          },
        ],
        PlaySessionId: "aa",
      });
    if (url.includes("stream.mp4")) return new Response("media");
    return new Response(null, { status: 204 });
  });
  require("../desktop/main.cjs");
  await Promise.resolve();
  handlers.window("full");
  assert.equal(full, true);
  await handlers.launch("netflix");
  assert.equal(calls[0], "https://www.netflix.com/");
  await handlers.launch("crunchyroll");
  assert.equal(calls.at(-1), "https://www.crunchyroll.com/");
  await assert.rejects(handlers.launch("unknown"));
  frame.url = "https://test.invalid/";
  assert.throws(() => handlers.state());
  frame.url = pathToFileURL("dist/index.html").href;
  await handlers.connect("https://test.invalid", "fixture", "not-a-password");
  const state = handlers.state();
  assert(!JSON.stringify(state).includes("token"));
  assert(
    !fs
      .readFileSync(path.join(folder, "catalog.json"), "utf8")
      .includes("not-a-password"),
  );
  const key = state.servers[0].id + "_12";
  const info = await handlers.info(key, 5, 1);
  assert.equal(info.subs.length, 1);
  assert.equal(info.audio.length, 1);
  assert.equal(await (await media(new Request(info.src))).text(), "media");
  assert.match(calls.at(-1)[0], /audioStreamIndex=1/);
  await handlers.report(key, "/Progress", 32, info.session, info.source, false);
  assert.equal(JSON.parse(calls.at(-1)[2]).PositionTicks, 320000000);
  await handlers.flag(key, "favorite", true);
  assert.match(calls.at(-1)[0], /UserFavoriteItems/);
  handlers.remove(state.servers[0].id);
  assert.equal(handlers.state().servers.length, 0);
});
