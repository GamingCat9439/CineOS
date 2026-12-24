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
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 810 },
  });
  await page.addInitScript(() => {
    window.cine = {
      changed: () => () => {},
      cache: async () => {},
      state: async () => ({
        folders: [],
        images: [],
        apps: [],
        servers: window.fixture
          ? [{ id: "ab", url: "https://test.invalid" }]
          : [],
      }),
      list: async () => [
        {
          id: "ab_cd",
          title: "Orbital",
          kind: "Movie",
          art: "./0.jpg",
          back: "./0.jpg",
          position: 12,
          duration: 30,
        },
      ],
      scan: async () => ({ items: [], errors: [] }),
    };
  });
  await page.goto(pathToFileURL("dist/index.html").href);
  const original = [
    "netflix",
    "primevideo",
    "disney",
    "youtube",
    "spotify",
    "appletv",
    "max",
    "twitch",
    "plex",
    "jellyfin",
  ];
  for (const favorites of [original, ["disney", "netflix"]]) {
    await page.evaluate((favorites) => {
      localStorage.setItem(
        "settings",
        JSON.stringify({
          favorites,
          ready: true,
          motion: false,
          sounds: false,
        }),
      );
    }, favorites);
    await page.reload();
    await page.waitForSelector(".apps .disney");
    const roll = page.locator(".apps .crunchyroll");
    assert.equal(await roll.count(), favorites === original ? 1 : 0);
    await page.locator("[data-id=tab3]").click();
    await page.locator(".apps .netflix").focus();
    const seen = new Set();
    for (let n = 0; n < 11; n++) {
      const [id, loaded] = await page.evaluate(async () => {
        const el = document.activeElement;
        const img = el.querySelector("img");
        await img.decode();
        return [el.dataset.item, img.naturalWidth > 0];
      });
      assert(loaded);
      seen.add(id);
      if (n !== 10) {
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(100);
      }
    }
    assert.deepEqual(seen, new Set([...original, "crunchyroll"]));
  }
  await page.keyboard.press("Enter");
  await page.waitForSelector(".Jellyfin");
  assert.equal(await page.locator(".Jellyfin [data-id=server]").count(), 1);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window.fixture = true));
  await page.locator("[data-id=settings]").click();
  await page.locator("[data-id=Servers]").click();
  await page.locator("[data-id=sync]").click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".apps .jellyfin").click();
  await page.waitForSelector(".Jellyfin .tile");
  assert.equal(await page.locator(".Jellyfin .tile").count(), 2);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".Details");
  console.log(
    "Jellyfin setup, library, details, both upgrade paths and all 11 service images passed",
  );
} finally {
  await browser.close();
}
