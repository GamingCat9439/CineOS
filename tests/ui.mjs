import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: [
    "--allow-file-access-from-files",
    "--disable-gpu",
    "--no-zygote",
    "--single-process",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 200));
  });
  await page.addInitScript(() => {
    window.pad = -1;
    window.records = [];
    navigator.getGamepads = () =>
      window.pad < 0
        ? []
        : [
            {
              index: 0,
              buttons: Array.from({ length: 16 }, (_, i) => ({
                pressed: i === window.pad,
              })),
              axes: [0, 0, 0, window.pad === 18 ? -1 : 0],
            },
          ];
    window.serviceLog = [];
    window.tvCalls = [];
    window.cine = {
      tv: async (key, value) => {
        window.tvCalls.push([key, value]);
        if (key === "volume") return value === "toggle" ? "CineOS · Android Direct · +6 dB" : value === "route" ? "CineOS · Emulator · +6 dB" : "40%";
        if (key === "status")
          return window.readyTV
            ? {
                sdk: "C:\\Android\\Sdk",
                devices: [{ name: "CineOS_TV", type: "Google TV" }],
                selected: "CineOS_TV",
                ready: true,
                apps: [
                  "org.jellyfin.androidtv",
                  "com.google.android.youtube.tv",
                ],
              }
            : { sdk: "", devices: [], apps: [] };
      },
      status: (fn) => {
        window.statusFn = fn;
        return () => {};
      },
      service: async (action, id) => {
        window.serviceLog.push(action);
        if (action === "open") window.embedded = id;
      },
      changed: () => () => {},
      cache: async () => {},
      state: async () => ({ folders: [], images: [], apps: [], servers: [] }),
      scan: async () => ({ items: window.records, errors: [] }),
      launch: async (id) => (window.launched = id),
      window: async (action) => (window.action = action),
      paste: async () => "Paste",
    };
  });
  const press = async (key) => {
    await page.keyboard.press(key);
    await page.waitForTimeout(100);
  };
  const button = (id) =>
    page.locator('[data-scope=active] [data-id="' + id + '"]');
  const click = async (id) => {
    await button(id).first().click({ timeout: 3000 });
    await page.waitForTimeout(90);
  };
  const pad = async (i) => {
    await page.evaluate((i) => (window.pad = i), i);
    await page.waitForTimeout(125);
    await page.evaluate(() => (window.pad = -1));
    await page.waitForTimeout(75);
  };
  const focus = () => page.evaluate(() => document.activeElement.dataset.id);
  const shot = async (n) => {
    if (process.env.FAST) return;
    await page.waitForTimeout(650);
    await page.screenshot({ path: "docs/" + n + ".jpg", quality: 92 });
  };
  await page.goto(pathToFileURL("dist/index.html").href);
  await page.waitForTimeout(1250);
  await shot("Setup");
  console.log("start", await focus());
  await press("Enter");
  await shot("Home");
  console.log("home", await focus());
  await pad(3);
  console.log("quick", await focus());
  await shot("Quick");
  await pad(1);
  assert.equal(await focus(), "hero");
  await press("ArrowDown");
  console.log("down", await focus());
  await press("ArrowRight");
  await press("Enter");
  assert.equal(await page.evaluate(() => window.launched), undefined);
  assert.equal(await page.evaluate(() => window.embedded), "primevideo");
  await pad(1);
  assert.equal(await focus(), "Favorite appsprimevideo");
  for (const id of ["netflix", "disney", "crunchyroll"]) {
    const mark = button("Favorite apps" + id).locator("img");
    assert(
      await mark.evaluate((el) => el.naturalWidth > 0 && el.clientWidth > 0),
    );
  }
  for (let n = 0; n < 3; n++) await pad(15);
  assert.equal(await focus(), "Favorite appscrunchyroll");
  await pad(0);
  assert.equal(await page.evaluate(() => window.embedded), "crunchyroll");
  await page.evaluate(() => window.statusFn("crunchyroll", "bar", "hide"));
  await page.locator(".serviceBar").waitFor({ state: "hidden", timeout: 2000 });
  await page.evaluate(() => window.statusFn("crunchyroll", "bar", "show"));
  await page
    .locator(".serviceBar")
    .waitFor({ state: "visible", timeout: 2000 });
  await pad(9);
  assert.equal(await focus(), "resumeService");
  await shot("ServiceMenu");
  await pad(0);
  await pad(1);
  assert.equal(await focus(), "Favorite appscrunchyroll");
  assert.deepEqual(await page.evaluate(() => window.serviceLog), [
    "open",
    "close",
    "open",
    "hide",
    "show",
    "close",
  ]);
  await click("Favorite appscrunchyroll");
  await page.evaluate(() => window.statusFn("crunchyroll", "blocked", ""));
  await click("inBrowser");
  assert.equal(await page.evaluate(() => window.launched), "crunchyroll");
  console.log("Crunchyroll launch and brand checks passed");
  await click("Favorite appsyoutube");
  await page.evaluate(() => window.statusFn("youtube", "profile", "tv"));
  await pad(1);
  assert.equal(await page.evaluate(() => window.serviceLog.at(-1)), "back");
  await pad(9);
  await shot("YouTubeMenu");
  await click("switchProfile");
  assert.equal(await page.evaluate(() => window.serviceLog.at(-1)), "desktop");
  await page.evaluate(() => window.statusFn("youtube", "profile", "web"));
  await pad(9);
  await click("switchProfile");
  assert.equal(await page.evaluate(() => window.serviceLog.at(-1)), "tv");
  await pad(8);
  assert.equal(await focus(), "Favorite appsyoutube");
  console.log("YouTube B, View and profile switching passed");
  await press("x");
  await shot("Keyboard");
  await pad(0);
  assert.equal(await page.locator(".typed").textContent(), "1");
  console.log(
    "key",
    await page.locator(".typed").textContent({ timeout: 1500 }),
  );
  await press("Escape");
  await press("Escape");
  await click("hero");
  await page.waitForTimeout(1200);
  console.log(
    "play",
    await page.evaluate(() => [
      document.querySelector("video")?.currentTime,
      document.querySelector("video")?.error?.message,
    ]),
  );
  assert(
    await page.evaluate(() => document.querySelector("video").currentTime > 0),
  );
  await shot("Playback");
  await pad(0);
  assert(await page.evaluate(() => document.querySelector("video").paused));
  await click("forward");
  assert(
    await page.evaluate(() => document.querySelector("video").currentTime > 9),
  );
  await press("Escape");
  await press("F11");
  assert.equal(await page.evaluate(() => window.action), "full");
  await page.reload();
  await page.waitForTimeout(1300);
  assert.equal(await focus(), "hero");
  assert(await page.evaluate(() => JSON.parse(localStorage.settings).ready));
  await press("x");
  await page.keyboard.type("orbital");
  await press("Enter");
  assert.equal(await page.locator(".Search .tile").count(), 1);
  await press("Escape");
  await click("settings");
  await click("Servers");
  await click("server");
  await page.keyboard.type("example.invalid");
  await press("Enter");
  assert.equal(await page.locator(".typed").textContent(), "");
  await page.keyboard.type("viewer");
  await press("Enter");
  await page.keyboard.type("demo");
  assert.equal(await page.locator(".typed").textContent(), "••••");
  await press("Escape");
  await press("Escape");
  await press("Escape");
  await click("settings");
  await click("Appearance");
  await click("theme");
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.settings).theme),
    "Google TV",
  );
  await press("Escape");
  assert.equal(await focus(), "Appearance");
  await press("Escape");
  assert.equal(await focus(), "settings");
  await page.evaluate(() => {
    window.records = Array.from({ length: 3000 }, (_, i) => ({
      id: "m" + i,
      title: "Film " + i,
      kind: "Movie",
      created: 3000 - i,
      src: "./missing.webm",
    }));
  });
  await click("settings");
  await click("Servers");
  await click("sync");
  await press("Escape");
  await press("Escape");
  await click("tab1");
  await press("ArrowDown");
  await press("ArrowDown");
  console.log("movies", await focus());
  await button("Moviesm0").focus();
  for (let i = 0; i < 11; i++) await press("ArrowRight");
  assert.equal(await focus(), "Moviesm11");
  for (let i = 0; i < 11; i++) {
    await press("ArrowLeft");
  }
  assert.equal(await focus(), "Moviesm0");
  assert((await page.locator(".tile").count()) < 20);
  await press("Enter");
  await press("Enter");
  await page.waitForTimeout(500);
  assert(await button("external").count());
  await press("Escape");
  await press("Escape");
  assert.equal(await focus(), "Moviesm0");
  for (const width of [2560, 3840]) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    assert(
      await page.evaluate(
        () =>
          document.querySelector("article").getBoundingClientRect().bottom <
          document.querySelector(".shelves").getBoundingClientRect().top,
      ),
    );
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await click("tab3");
  await shot("Apps");
  await click("tvHub");
  await shot("GoogleTVSetup");
  await page.evaluate(() => (window.readyTV = true));
  await click("tvRefresh");
  await shot("GoogleTV");
  await click("tvBoost");
  assert.match(await page.locator(".tvLevel").innerText(), /\+6 dB/);
  await shot("AudioBoost");
  await click("tvRoute");
  assert.match(await page.locator(".tvLevel").innerText(),/Emulator/);
  await click("tvMixer");
  await click("android-org.jellyfin.androidtv");
  await click("tvWatch");
  await page.keyboard.type("Xy 9");
  await press("Backspace");
  await pad(11);
  await page.waitForSelector(".tvKeyboard");
  await pad(0);
  await page.keyboard.type("uiz");
  await shot("TVKeyboard");
  await click("done");
  await press("Enter");
  await press("-");
  await page.waitForSelector(".tvVolumeHud");
  await pad(18);
  await pad(0);
  await pad(8);
  const calls = await page.evaluate(() => window.tvCalls);
  assert.deepEqual(calls.filter(([k])=>k==="text").map(([,v])=>v),["X","y"," ","9","quiz"]);
  for(const key of ["enter","erase"])assert(calls.some(([k,v])=>k==="key" && v===key));
  assert(calls.some(([k]) => k === "mixer"));
  for(const action of ["toggle","down","up"]) assert.equal(calls.filter(([k,v])=> k==="volume" && v===action).length,1);
  assert(
    calls.some(([k, v]) => k === "open" && v === "org.jellyfin.androidtv"),
  );
  assert(calls.some(([k, v]) => k === "key" && v === "a"));
  await press("Escape");
  assert.equal(await focus(), "tvHub");
  assert.deepEqual(errors, []);
  console.log("Renderer checks passed");
} finally {
  await browser.close();
}
