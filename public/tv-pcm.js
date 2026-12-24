// Stereo at the negotiated AudioContext rate. All indices are sample frames, independent of packet boundaries.
const CAP = 32768,
  MASK = CAP - 1,
  PRELOAD = 4608,
  FADE = 240;
class TVPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(CAP * 2);
    this.read = this.write = this.fade = this.rate = 0;
    this.running = false;
    this.underruns = this.resets = 0;
    this.target = PRELOAD;
    this.idle = 0;
    this.lastL = this.lastR = this.bridge = 0;
    this.port.onmessage = ({ data }) => this.push(data);
  }
  push(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < bytes.byteLength; i += 4) {
      const index = (this.write++ & MASK) * 2;
      this.ring[index] = view.getInt16(i, true) / 32768;
      this.ring[index + 1] = view.getInt16(i + 2, true) / 32768;
    }
    // A long renderer stall can deliver a backlog. Rejoin near live with a short blend.
    if (this.write - this.read > 16800) {
      this.resets++;
      this.read = this.write - this.target;
      this.port.postMessage?.([this.underruns, this.resets]);
      this.fromL = this.lastL;
      this.fromR = this.lastR;
      this.bridge = FADE;
    }
  }
  process(_, outputs) {
    const left = outputs[0][0],
      right = outputs[0][1];
    let queued = this.write - this.read;
    if (!this.running) {
      if (queued < this.target) {
        this.idle += left.length;
        // A brief interruption indicates jitter. A long pause should not
        // permanently increase latency when the next programme starts.
        if (this.idle > 24000) this.target = PRELOAD;
        return true;
      }
      this.idle = 0;
      this.running = true;
      this.fade = 0;
      this.rate = 0;
    }
    // Gently reconcile different emulator and sound-card clocks with a dead band.
    const correction =
      queued < this.target - 1728
        ? -0.003
        : queued > this.target + 2112
          ? 0.003
          : 0;
    this.rate += (correction - this.rate) * 0.02;
    for (let i = 0; i < left.length; i++) {
      queued = this.write - this.read;
      if (queued < 2) {
        this.underruns++;
        if (this.underruns > 1)
          this.target = Math.min(9216, this.target + 1536);
        this.port.postMessage?.([this.underruns, this.resets]);
        this.running = false;
        this.read = this.write;
        this.lastL = this.lastR = 0;
        break;
      }
      const a = (this.read & MASK) * 2,
        b = (a + 2) % (CAP * 2),
        mix = this.read - Math.floor(this.read);
      this.fade = Math.max(
        0,
        Math.min(1, this.fade + 1 / FADE, (queued - 2) / FADE),
      );
      let l = (this.ring[a] + (this.ring[b] - this.ring[a]) * mix) * this.fade;
      let r =
        (this.ring[a + 1] + (this.ring[b + 1] - this.ring[a + 1]) * mix) *
        this.fade;
      if (this.bridge > 0) {
        const f = this.bridge-- / FADE;
        l += (this.fromL - l) * f;
        r += (this.fromR - r) * f;
      }
      left[i] = this.lastL = l;
      right[i] = this.lastR = r;
      this.read += 1 + this.rate;
    }
    return true;
  }
}
registerProcessor("cineos-pcm", TVPCM);
