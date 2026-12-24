import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scan, web, api, browse } from "../desktop/library.cjs";
test("canonical folder entries, sidecars and inaccessible roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cine-"));
  try {
    for (const f of [
      "Film (2024).mp4",
      "poster.jpg",
      "Show.S02E07.mkv",
      "Show.S02E07.vtt",
      "other.exe",
    ])
      await writeFile(path.join(root, f), "");
    const { items, errors } = await scan([root, root, root + "bad"]);
    assert.equal(items.length, 2);
    assert.equal(errors.length, 1);
    assert.equal(items.find((i) => i.kind === "Movie").title, "Film");
    assert.match(items.find((i) => i.series === "Show").sub, /^cine:/);
  } finally {
    await rm(root, { recursive: true });
  }
});
test("external links require plain web destinations", () => {
  for (const bad of [
    "file:///C:/Windows",
    "javascript:alert(1)",
    "https://user:pass@server/",
    "data:text/html,test",
  ])
    assert.throws(() => web(bad));
  assert.equal(web("https://example.com"), "https://example.com/");
});
test("Jellyfin fixture · authenticated browsing, expired login, offline", async (t) => {
  const server = {
    url: "https://test.invalid",
    token: "fake",
    device: "test",
    id: "aa",
    user: "ff",
  };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(options.headers.Authorization, /Token="fake"/);
    if (url.endsWith("/401")) return new Response(null, { status: 401 });
    if (url.endsWith("/offline")) throw Error();
    assert.equal(new URL(url).searchParams.get("parentId"), "ab");
    return Response.json({
      Items: [
        {
          Id: "12",
          Name: "Title",
          Type: "Episode",
          ImageTags: { Primary: "x" },
          UserData: { PlaybackPositionTicks: 510000000, IsFavorite: true },
        },
      ],
    });
  });
  const [item] = await browse(server, "ab");
  assert.equal(item.position, 51);
  assert.equal(item.favorite, true);
  assert.equal(item.art, "cine://server/aa_12/Primary");
  await assert.rejects(api(server, "/401"), /expired/);
  await assert.rejects(api(server, "/offline"), /unavailable/);
});
