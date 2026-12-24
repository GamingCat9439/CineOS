const path = require("node:path");
const {spawn} = require("node:child_process");

// Only suppress the original output after Chromium has scheduled real PCM.
// The child owns restoration even if Electron exits without running cleanup.
function guard(win, pid, warn, ipc, start = spawn, resources = process.resourcesPath) {
  let child, expiry, warning, notified = false;
  function release() {
    clearTimeout(expiry);
    clearTimeout(warning);
    const old = child;
    child = undefined;
    old?.stdin.end();
  }
  function report() {
    if (!notified) warn("Echo? Mute only Android Emulator in Windows mixer");
    notified = true;
  }
  function playing(event, active) {
    if (event.sender !== win.webContents) return;
    if (active !== true) return release();
    if (!Number.isSafeInteger(pid) || pid <= 0) return report();
    if (!child) {
      const file = path.join(resources,"CineOS-Mixer.exe");
      const proc = start(file,[String(pid)],{windowsHide:true,stdio:["pipe","pipe","ignore"]});
      child = proc;
      warning = setTimeout(report, 4500);
      proc.stdout.on("data",chunk=>{
        if(child===proc && chunk.toString().includes("ready")) clearTimeout(warning);
      });
      const ended = () => {
        if (child !== proc) return;
        clearTimeout(warning);
        report();
      };
      proc.stdin.on("error",ended);
      proc.on("error",ended);
      proc.on("exit",ended);
    }
    clearTimeout(expiry);
    expiry = setTimeout(release, 3000);
  }
  ipc.on("tv-audio-playing",playing);
  return () => {
    ipc.removeListener("tv-audio-playing",playing);
    release();
  };
}
module.exports = {guard};
