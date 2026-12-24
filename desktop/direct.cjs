const path = require("node:path");
const net = require("node:net");
const fs = require("node:fs");
const { randomInt, createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const digest =
  "24c077cb675b72adfa759e9d46a561585201a999fba172e196de85c71aae7e56";

// TCP chunks may end in the middle of a stereo sample. Deliver 10 ms blocks
// without interpreting silence or applying packet-boundary corrections.
function blocks(send) {
  let buffer = Buffer.allocUnsafe(1920),
    offset = 0;
  return (chunk) => {
    for (let i = 0; i < chunk.length;) {
      const size = Math.min(buffer.length - offset, chunk.length - i);
      chunk.copy(buffer, offset, i, i + size);
      offset += size;
      i += size;
      if (offset === buffer.length) {
        send(buffer);
        buffer = Buffer.allocUnsafe(1920);
        offset = 0;
      }
    }
  };
}

function direct({
  win,
  sdk,
  serial,
  name,
  jar,
  gain,
  adb,
  fallback,
  start = spawn,
}) {
  if (!/^emulator-\d{4,5}$/.test(serial))
    throw Error("Select a local emulator");
  const id = randomInt(1, 0x80000000).toString(16).padStart(8, "0");
  const file = "/data/local/tmp/cineos-" + id + ".jar";
  const socketName = "localabstract:scrcpy_" + id;
  let proc,
    socket,
    port,
    timeout,
    retry,
    other,
    closed = false,
    ended = false,
    uploaded = false;
  let status = "starting",
    frames = 0,
    peak = 0,
    received = false;
  const command = (...args) => adb(sdk, ["-s", serial, ...args]);
  const send = (data) => {
    if (!closed && !win.isDestroyed()) win.webContents.send("tv-audio", data);
  };
  function cleanup() {
    clearTimeout(timeout);
    clearTimeout(retry);
    socket?.destroy();
    proc?.kill();
    if (port) {
      const bound = "tcp:" + port;
      port = undefined;
      void command("forward", "--remove", bound).catch(() => {});
    }
    if (uploaded) {
      uploaded = false;
      void command("shell", "rm", "-f", file).catch(() => {});
    }
  }
  function stop() {
    if (closed) return;
    closed = true;
    win.removeListener("closed", stop);
    cleanup();
    if (other) other();
    else if (received && !win.isDestroyed())
      win.webContents.send("tv-audio", null);
  }
  function fail(why) {
    if (closed || ended) return;
    ended = true;
    status = why;
    cleanup();
    if (received) send(null);
    try {
      other = fallback(gain);
      send({
        error: "Android Direct unavailable · Using emulator audio boost",
      });
    } catch {
      stop.failed = true;
      send({ error: "Boost unavailable · Reopen Watch in CineOS" });
    }
  }
  const feed = blocks((pcm) => {
    if (closed || ended) return;
    if (!received) {
      received = true;
      clearTimeout(timeout);
      status = "playing";
      send({ gain, rate: 48000 });
      send({ error: "Android Direct · 48 kHz stereo" });
    }
    for (let i = 0; i < pcm.length; i += 2)
      peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    frames += 480;
    send({ pcm });
  });
  function connect() {
    if (closed || ended) return;
    const client = (socket = net.createConnection({ host: "127.0.0.1", port }));
    client.on("data", feed);
    client.on("error", () => client.destroy());
    client.once("close", () => {
      if (closed || ended) return;
      if (received) fail("socket closed");
      else retry = setTimeout(connect, 100);
    });
  }
  async function launch() {
    if (
      createHash("sha256").update(fs.readFileSync(jar)).digest("hex") !== digest
    )
      return fail("helper verification failed");
    if ((await command("emu", "avd", "name")).split(/\r?\n/)[0].trim() !== name)
      return fail("device changed");
    if (closed) return;
    status = "copying helper";
    await command("push", jar, file);
    uploaded = true;
    if (closed) return cleanup();
    await command("shell", "chmod", "444", file);
    if (closed) return;
    status = "connecting";
    const bound = Number(await command("forward", "tcp:0", socketName));
    if (!Number.isInteger(bound) || bound < 1 || bound > 65535)
      return fail("forward failed");
    port = bound;
    if (closed) return cleanup();
    proc = start(
      path.join(sdk, "platform-tools", "adb.exe"),
      [
        "-s",
        serial,
        "shell",
        "CLASSPATH=" + file,
        "app_process",
        "/",
        "com.genymobile.scrcpy.Server",
        "5.2",
        "scid=" + id,
        "tunnel_forward=true",
        "video=false",
        "control=false",
        "audio=true",
        "audio_source=output",
        "audio_codec=raw",
        "raw_stream=true",
        "cleanup=false",
        "power_on=false",
      ],
      { windowsHide: true, stdio: "ignore" },
    );
    proc.on("error", () => fail("helper failed"));
    proc.on("exit", () => fail("helper exited"));
    timeout = setTimeout(() => fail("no PCM"), 8000);
    connect();
  }
  stop.gain = (value) => {
    gain = value;
    if (other) other.gain(value);
    else if (received) send({ gain });
  };
  stop.route = () => (other ? "Emulator fallback" : "Android Direct");
  stop.diagnostics = () =>
    "Android Direct · " +
    status +
    " · " +
    Math.round(frames / 48000) +
    " s · peak " +
    (peak ? (20 * Math.log10(peak / 32768)).toFixed(1) + " dBFS" : "silent") +
    (other ? "\nFallback: " + other.diagnostics() : "");
  win.on("closed", stop);
  void launch().catch(() => fail(status + " failed"));
  return stop;
}
module.exports = { direct, blocks };
