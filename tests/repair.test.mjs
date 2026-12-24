import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { decode } from "../desktop/tv-audio.cjs";
const require = createRequire(import.meta.url);
const { repair } = require("../desktop/repair.cjs");
function measure(damaged) {
  const clean = repair();
  let last = 0,
    max = 0,
    sourcePeak = 0,
    prev = 0,
    frame = 0;
  for (let p = 0; p < 100; p++) {
    const data = Buffer.alloc(960 * 4);
    for (let i = 0; i < 960; i++) {
      let value = Math.round(3000 * Math.sin(frame++ * 0.037));
      if (damaged && i === 350) value = 24000;
      if (damaged && i > 950) value = 0;
      data.writeInt16LE(value, i * 4);
      data.writeInt16LE(-value, i * 4 + 2);
    }
    if (damaged) frame += 27;
    const packet = decode(Buffer.concat([Buffer.from([26, 128, 30]), data]));
    const result = clean(Buffer.from(packet));
    if (!damaged) assert.deepEqual(result, packet);
    for (let i = 0; i < result.length; i += 4) {
      const x = result.readInt16LE(i),
        y = packet.readInt16LE(i);
      max = Math.max(max, Math.abs(last - x));
      sourcePeak = Math.max(sourcePeak, Math.abs(prev - y));
      last = x;
      prev = y;
      assert.equal(x + result.readInt16LE(i + 2), 0);
    }
  }
  return { max, sourcePeak };
}
test("clean wave remains bit exact", () => assert(measure(false).max <= 112));
test("packet padding, skipped samples and isolated spikes", () => {
  const m = measure(true);
  console.log(m);
  assert(m.max < 350);
});
