// Stereo S16LE. Repair before boost so a single damaged sample cannot drive the
// compressor for the following syllable. No frame insertion or removal.
function repair(stats = { spikes: 0, joins: 0, gaps: 0 }) {
  const previous = [0, 0],
    slope = [0, 0];
  let started = false;
  const limit = (x) =>
    Math.max(-32768, Math.min(32767, Math.sign(x) * Math.round(Math.abs(x))));
  return (pcm) => {
    const frames = pcm.length / 4;
    if (!frames) return pcm;
    const data = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    // Exact digital silence inside a waveform is different from quiet speech.
    for (let i = 1; i < frames; i++) {
      if (data.getInt32(i * 4, true) !== 0) continue;
      const start = i;
      while (i < frames && data.getInt32(i * 4, true) === 0) i++;
      if (i - start < 3) continue;
      for (let c = 0; c < 2; c++) {
        const at = (j) => data.getInt16(j * 4 + 2 * c, true);
        const put = (j, x) => data.setInt16(j * 4 + 2 * c, limit(x), true);
        const a = at(start - 1),
          b = i < frames ? at(i) : 0;
        if (Math.max(Math.abs(a), Math.abs(b)) < 48) continue;
        if (i < frames && i - start <= 48) {
          for (let j = start; j < i; j++)
            put(j, a + ((b - a) * (j - start + 1)) / (i - start + 1));
        } else {
          const n = Math.min(64, start - 1);
          for (let j = 0; j < n; j++)
            put(start - 1 - j, (at(start - 1 - j) * j) / n);
          const m = Math.min(64, frames - i);
          for (let j = 0; j < m; j++) put(i + j, (at(i + j) * j) / m);
        }
        stats.gaps++;
      }
    }
    for (let c = 0; c < 2; c++) {
      const at = (j) => data.getInt16(j * 4 + 2 * c, true);
      const put = (j, x) => data.setInt16(j * 4 + 2 * c, limit(x), true);
      for (let i = 2; i < frames - 2; i++) {
        const a = at(i - 1),
          b = at(i + 1),
          x = at(i);
        const neighborhood = Math.max(
          24,
          Math.abs(a - at(i - 2)),
          Math.abs(b - at(i + 2)),
          Math.abs(a - b),
        );
        if (
          (x - a) * (x - b) > 0 &&
          Math.min(Math.abs(x - a), Math.abs(x - b)) > 8 * neighborhood
        ) {
          put(i, (a + b) / 2);
          stats.spikes++;
        }
      }
      // Smooth a boundary step only when it is an outlier relative to both
      // adjacent slopes. A continuous waveform is passed through untouched.
      if (started && frames >= 4) {
        const delta = at(0) - previous[c];
        const local = Math.max(
          24,
          Math.abs(slope[c]),
          Math.abs(at(1) - at(0)),
          Math.abs(at(2) - at(1)),
        );
        if (Math.abs(delta) > local * 3) {
          const n = Math.min(96, frames - 1);
          for (let i = 0; i < n; i++) {
            const t = i / n;
            put(i, at(i) - delta * (1 - t * t * (3 - 2 * t)));
          }
          stats.joins++;
        }
      }
      slope[c] = frames > 1 ? at(frames - 1) - at(frames - 2) : 0;
      previous[c] = at(frames - 1);
    }
    started = true;
    return pcm;
  };
}
module.exports = { repair };
