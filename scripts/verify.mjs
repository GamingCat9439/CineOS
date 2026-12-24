import fs from "node:fs";
import assert from "node:assert/strict";
import { NtExecutable, NtExecutableResource, Resource } from "resedit";
const app = NtExecutable.from(
  fs.readFileSync("release/win-unpacked/CineOS.exe"),
);
assert.equal(app.is32bit(), false);
const res = NtExecutableResource.from(app);
const info = Resource.VersionInfo.fromEntries(res.entries)[0];
const values = info.getStringValues(info.getAvailableLanguages()[0]);
assert.equal(values.ProductName, "CineOS");
const icons = Resource.IconGroupEntry.fromEntries(
  res.entries,
)[0].getIconItemsFromEntries(res.entries);
assert(icons.length >= 5);
console.log(values.ProductName, values.FileVersion, icons.length, "icon sizes");
