import { Resvg } from "@resvg/resvg-js";
import fs from "node:fs";
import ico from "png-to-ico";
const pics = [256, 128, 64, 48, 32, 16].map((width) =>
  new Resvg(fs.readFileSync("build/CineOS.svg"), {
    fitTo: { mode: "width", value: width },
  })
    .render()
    .asPng(),
);
fs.writeFileSync("build/icon.ico", await ico(pics));
for (const logo of [
  "crunchyroll",
  "primevideo",
  "spotify",
  "appletv",
  "youtube",
  "twitch",
  "plex",
  "jellyfin",
]) {
  const svg = fs.readFileSync(
    "node_modules/simple-icons/icons/" + logo + ".svg",
    "utf8",
  );
  fs.writeFileSync(
    "public/" + logo + ".svg",
    svg.replace(
      "<path ",
      `<path fill="${{ spotify: "#1ed760", youtube: "#ff0000", plex: "#e5a00d" }[logo] || "white"}" `,
    ),
  );
}
