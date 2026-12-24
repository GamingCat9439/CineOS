const http2 = require("node:http2");
const { discoverEndpoint, parser, fields } = require("./tv-stream.cjs");

// EmulatorController.AudioFormat: 48 kHz, stereo, signed little-endian 16 bit.
const request = Buffer.from([0,0,0,0,8, 8,128,247,2, 16,1, 24,1]);
function decode(message) {
  const packet = fields(message);
  if (packet[1]) {
    const format = fields(packet[1]);
    if (format[1] !== 48000 || format[2] !== 1 || format[3] !== 1)
      throw Error("Unexpected audio format");
  }
  const pcm = packet[3];
  if (!pcm?.length) return null;
  if (!Buffer.isBuffer(pcm) || pcm.length % 4 || pcm.length > 192000)
    throw Error("Invalid stereo audio");
  return pcm;
}

// Keep PCM independent of large video frames and isolate audio failures.
function listen(win, port, name, gain, endpoint = discoverEndpoint(name,port)) {
  const client = http2.connect("http://127.0.0.1:" + endpoint.port);
  let closed = false, stream, timer;
  const send = data => {
    if (!win.isDestroyed()) win.webContents.send("tv-audio",data);
  };
  let unguard;
  if (process.platform === "win32" && endpoint.pid) {
    const {app, ipcMain} = require("electron");
    unguard = require("./tv-mixer.cjs").guard(win, endpoint.pid, error => send({error}), ipcMain,
      undefined, app.isPackaged ? process.resourcesPath : require("node:path").join(__dirname,"../build"));
  }
  function stop() {
    if (closed) return;
    closed = true;
    unguard?.();
    clearTimeout(timer);
    win.removeListener("closed",stop);
    stream?.destroy();
    client.destroy();
    send(null);
  }
  function fail() {
    if (closed) return;
    stop.failed = true;
    stop();
    send({error:"Audio stream unavailable · Using emulator sound"});
  }
  win.on("closed",stop);
  client.on("error",fail);
  stream = client.request({
    ":method":"POST",":path":"/android.emulation.control.EmulatorController/streamAudio",
    "content-type":"application/grpc",te:"trailers",authorization:"Bearer "+endpoint.token,
    "grpc-accept-encoding":"identity"
  });
  const receive = parser(pcm => {
    if (closed) return;
    clearTimeout(timer);
    send({pcm});
  },decode);
  stream.on("error",fail).on("end",fail).on("close",fail);
  stream.on("response",h=>{ if(h[":status"]!==200 || Number(h["grpc-status"]||0)) fail(); });
  stream.on("data",chunk=>{try { receive(chunk); } catch { fail(); }});
  timer = setTimeout(()=>send({error:"Waiting for TV audio · Play a video"}),6000);
  stop.gain = value => {if (!closed) send({gain:value});};
  stop.gain(gain);
  stream.end(request);
  return stop;
}
module.exports = {listen,decode};
