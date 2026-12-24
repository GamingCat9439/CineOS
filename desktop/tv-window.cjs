const path = require("node:path");
function thumbnailProperties(w, h, sw, sh) {
  if (Math.min(w, h, sw, sh) <= 0)
    throw Error("Restore the emulator window first.");
  const scale = Math.min(w / sw, h / sh);
  const x = Math.round((w - sw * scale) / 2),
    y = Math.round((h - sh * scale) / 2);
  // dwmapi.h uses one-byte packing, including both BOOLs after opacity.
  const b = Buffer.alloc(45);
  b.writeUInt32LE(1 | 8 | 16);
  [x, y, w - x, h - y].forEach((value, i) => b.writeInt32LE(value, 4 + i * 4));
  b.writeInt32LE(1, 37);
  b.writeInt32LE(1, 41);
  return b;
}
function showWindow(win, root, port) {
  const k = require("koffi");
  const user = k.load("user32.dll"),
    kernel = k.load("kernel32.dll"),
    dwm = k.load("dwmapi.dll");
  const next = user.func(
    "uintptr_t FindWindowExW(uintptr_t,uintptr_t,void *,void *)",
  );
  const title = user.func("int GetWindowTextW(uintptr_t,void *,int)");
  const visible = user.func("int IsWindowVisible(uintptr_t)");
  const minimized = user.func("int IsIconic(uintptr_t)");
  const pid = user.func("uint32_t GetWindowThreadProcessId(uintptr_t,void *)");
  const rect = user.func("int GetClientRect(uintptr_t,void *)");
  const open = kernel.func("uintptr_t OpenProcess(uint32_t,int,uint32_t)");
  const image = kernel.func(
    "int QueryFullProcessImageNameW(uintptr_t,uint32_t,void *,void *)",
  );
  const close = kernel.func("int CloseHandle(uintptr_t)");
  const register = dwm.func(
    "int32_t DwmRegisterThumbnail(uintptr_t,uintptr_t,void *)",
  );
  const change = dwm.func(
    "int32_t DwmUpdateThumbnailProperties(uintptr_t,void *)",
  );
  const query = dwm.func("int32_t DwmQueryThumbnailSourceSize(uintptr_t,void *)");
  const release = dwm.func("int32_t DwmUnregisterThumbnail(uintptr_t)");
  function belongs(hwnd) {
    const id = Buffer.alloc(4);
    if (!pid(hwnd, id)) return false;
    const handle = open(0x1000, 0, id.readUInt32LE());
    if (!handle) return false;
    try {
      const b = Buffer.alloc(65536),
        len = Buffer.alloc(4);
      len.writeUInt32LE(32768);
      if (!image(handle, 0, b, len)) return false;
      const relative = path.relative(
        path.join(root, "emulator"),
        b.toString("utf16le", 0, len.readUInt32LE() * 2),
      );
      return (
        !relative.startsWith("..") &&
        !path.isAbsolute(relative) &&
        /^(?:qemu-system-[\w-]+|emulator)\.exe$/i.test(path.basename(relative))
      );
    } finally {
      close(handle);
    }
  }
  const dst = win.getNativeWindowHandle().readBigUInt64LE();
  let source = 0,
    prev = 0;
  const name = Buffer.alloc(2048);
  for (let i = 0; i < 4096; i++) {
    const hwnd = next(0, prev, null, null);
    if (!hwnd) break;
    prev = hwnd;
    if (!visible(hwnd) || minimized(hwnd)) continue;
    const n = title(hwnd, name, 1024);
    if (
      n &&
      new RegExp("[: ]" + port + "\\b").test(
        name.toString("utf16le", 0, n * 2),
      ) &&
      belongs(hwnd)
    ) {
      source = hwnd;
      break;
    }
  }
  if (!source)
    throw Error(
      "Restore the standalone emulator window and try again. A device docked in Android Studio cannot be shown here.",
    );
  // DWM mirrors the host window surface, not the Android framebuffer.
  const setDpi = user.func("uintptr_t SetThreadDpiAwarenessContext(intptr_t)");
  const dpi = user.func("uint32_t GetDpiForWindow(uintptr_t)");
  // Leave Qt in control of its rendering surface; forcing the outer window size can clip the guest.
  function restore() {}
  const out = Buffer.alloc(8);
  if (register(dst, source, out) !== 0) { restore(); throw Error("Windows could not show the emulator. Use its own window."); }
  const handle = out.readBigUInt64LE();
  let done = false;
  function stop() {
    if (done) return;
    done = true;
    win.removeListener("resize", resize);
    win.removeListener("closed", stop);
    release(handle);
    restore();
  }
  function size(hwnd) {
    const r = Buffer.alloc(16);
    if (!rect(hwnd, r)) throw Error("Window unavailable");
    return [r.readInt32LE(8), r.readInt32LE(12)];
  }
  function draw() {
    const context = setDpi(-4);
    if (!context) throw Error("DPI context unavailable");
    let props;
    try { props = thumbnailProperties(...size(dst), ...size(source)); }
    finally { setDpi(context); }
    if (change(handle, props) !== 0)
      throw Error("Windows could not update the TV view.");
  }
  function resize() {
    try {
      if (!win.isMinimized()) draw();
    } catch {
      stop();
    }
  }
  try {
    draw();
  } catch (e) {
    stop();
    throw e;
  }
  win.on("resize", resize);
  win.on("closed", stop);
  stop.diagnostics = () => {
    const context = setDpi(-4);
    try { const b=Buffer.alloc(8); const ok=query(handle,b)===0; return {client:size(source), destination:size(dst), thumbnail:ok?[b.readInt32LE(0),b.readInt32LE(4)]:null, dpi:dpi(source), electronZoomFactor:win.webContents.getZoomFactor()}; }
    finally { if(context) setDpi(context); }
  };
  return stop;
}
module.exports = { showWindow, thumbnailProperties };
