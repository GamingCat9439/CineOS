const { repair } = require("./repair.cjs");
const http2 = require("node:http2");
const { discoverEndpoint, parser, fields } = require("./tv-stream.cjs");

// EmulatorController.AudioFormat, signed little-endian 16-bit stereo.
const rates = [48000, 44100];
function request(rate) {
  return Buffer.from([
    0,
    0,
    0,
    0,
    8,
    8,
    128 | (rate & 127),
    128 | ((rate >> 7) & 127),
    rate >> 14,
    16,
    1,
    24,
    1,
  ]);
}
function decode(message, rate = 48000) {
  const packet = fields(message);
  const pcm = packet[3];
  if (!pcm?.length) return null;
  if (packet[1]?.length) {
    const format = fields(packet[1]);
    if ((format[1] ?? 44100) !== rate || format[2] !== 1 || format[3] !== 1)
      throw Error("Unexpected audio format");
  }
  if (!Buffer.isBuffer(pcm) || pcm.length % 4 || pcm.length > 192000)
    throw Error("Invalid stereo audio");
  return pcm;
}

// One lifetime per Watch session. Each attempt owns its decoder, mixer and HTTP/2 socket.
function listen(win, port, name, gain, endpoint) {
  const stats = { spikes: 0, joins: 0, gaps: 0 };
  let playback = "waiting for output";
  let active,
    closed = false,
    retry,
    failures = 0,
    rate = 48000;
  let packets = 0,
    attempts = 0,
    skipped = 0,
    reason = "none",
    state = "connecting";
  const send = (data) => {
    if (!win.isDestroyed()) win.webContents.send("tv-audio", data);
  };
  function release() {
    const old = active;
    if (!old) return;
    active = undefined;
    clearTimeout(old.timer);
    old.removeStats?.();
    old.unguard?.();
    old.stream?.destroy();
    old.client?.destroy();
    send(null);
  }
  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(retry);
    win.removeListener("closed", stop);
    release();
  }
  function connect() {
    if (closed || win.isDestroyed()) return stop();
    const current = (active = {});
    attempts++;
    const clean = repair(stats);
    let valid = 0,
      bad = 0;
    function fail(why, alternate = false, permanent = false) {
      if (active !== current || closed) return;
      reason = why;
      release();
      if (permanent || ++failures > 5) {
        state = "using emulator sound";
        stop.failed = true;
        stop.retrying = false;
        stop();
        send({
          error: why + " · Emulator sound active. Reopen Watch to retry.",
        });
        return;
      }
      if (alternate || (!valid && failures === 3))
        rate = rates.find((r) => r !== rate);
      state = "reconnecting";
      stop.retrying = true;
      if (failures === 2) send({ error: "Reconnecting TV audio · " + why });
      retry = setTimeout(connect, [250, 650, 1500, 3000, 5000][failures - 1]);
    }
    function status(headers) {
      const code = Number(headers["grpc-status"] || 0);
      if (code) fail("Audio gRPC " + code, code === 3, code === 12);
    }
    try {
      const target = endpoint || discoverEndpoint(name, port);
      const client = (current.client = http2.connect(
        "http://127.0.0.1:" + target.port,
      ));
      client.on("error", () => fail("Audio connection lost"));
      client.on("close", () => fail("Audio socket closed"));
      client.on("goaway", () => fail("Emulator closed connection"));
      if (process.platform === "win32" && target.pid) {
        const { app, ipcMain } = require("electron");
        function report(event, mode, starved, resets) {
          if (
            event.sender !== win.webContents ||
            !["worklet", "scheduled"].includes(mode)
          )
            return;
          if (
            ![starved, resets].every((n) => Number.isSafeInteger(n) && n >= 0)
          )
            return;
          playback =
            mode +
            " · " +
            starved +
            " underruns · " +
            resets +
            " backlog resets";
        }
        ipcMain.on("tv-audio-stats", report);
        current.removeStats = () =>
          ipcMain.removeListener("tv-audio-stats", report);
        current.unguard = require("./tv-mixer.cjs").guard(
          win,
          target.pid,
          (error) => send({ error }),
          ipcMain,
          undefined,
          app.isPackaged
            ? process.resourcesPath
            : require("node:path").join(__dirname, "../build"),
        );
      }
      const stream = (current.stream = client.request({
        ":method": "POST",
        ":path": "/android.emulation.control.EmulatorController/streamAudio",
        "content-type": "application/grpc",
        te: "trailers",
        authorization: "Bearer " + target.token,
        "grpc-accept-encoding": "identity",
      }));
      stream.on("error", () => fail("Audio request failed"));
      stream.on("end", () => fail("Audio stream ended"));
      stream.on("close", () => fail("Audio stream closed"));
      stream.on("response", (headers) => {
        if (headers[":status"] !== 200)
          fail("Audio HTTP " + Number(headers[":status"]));
        else status(headers);
      });
      stream.on("trailers", status);
      const receive = parser(
        (pcm) => {
          if (active !== current) return;
          clearTimeout(current.timer);
          packets++;
          if (++valid >= 50) failures = 0;
          stop.retrying = false;
          state = "receiving";
          send({ pcm: clean(pcm) });
        },
        (message) => {
          try {
            const pcm = decode(message, rate);
            if (pcm) bad = 0;
            return pcm;
          } catch (e) {
            skipped++;
            if (++bad >= 3)
              fail(
                e.message === "Unexpected audio format"
                  ? "Audio format mismatch"
                  : "Invalid audio packets",
                true,
              );
            return null;
          }
        },
        true,
      );
      stream.on("data", (chunk) => {
        if (active !== current) return;
        try {
          receive(chunk);
        } catch {
          fail("Invalid audio framing");
        }
      });
      // Android can legally keep the stream open without packets while paused.
      current.timer = setTimeout(() => {
        if (!client.socket || client.connecting)
          fail("Audio connection timeout");
        else send({ error: "Waiting for TV audio · Play a video" });
      }, 6000);
      send(rate === 48000 ? { gain } : { gain, rate });
      stream.end(request(rate));
    } catch {
      fail("Audio endpoint unavailable");
    }
  }
  stop.diagnostics = () =>
    state +
    " · " +
    rate +
    " Hz · " +
    packets +
    " packets · " +
    skipped +
    " skipped · " +
    attempts +
    " attempts · last issue " +
    reason +
    "\nOutput: " +
    playback +
    "\nChannel repairs: " +
    stats.spikes +
    " spikes · " +
    stats.joins +
    " joins · " +
    stats.gaps +
    " gaps";
  stop.gain = (value) => {
    gain = value;
    if (active) send({ gain });
  };
  win.on("closed", stop);
  connect();
  return stop;
}
module.exports = { listen, decode };
