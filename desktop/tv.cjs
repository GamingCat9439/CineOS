const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const execute = promisify(execFile);
const category = "android.intent.category.LEANBACK_LAUNCHER";
const keys = {
  erase: 67,
  enter: 66,
  up: 19,
  down: 20,
  left: 21,
  right: 22,
  a: 23,
  b: 4,
  x: 85,
  y: 3,
  lb: 88,
  rb: 87,
  lt: 89,
  rt: 90,
};
function discover(root, env = process.env, home = os.homedir()) {
  const sdk = [
    root,
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    path.join(
      env.LOCALAPPDATA || path.join(home, "AppData", "Local"),
      "Android",
      "Sdk",
    ),
  ].find(
    (p) =>
      p &&
      path.isAbsolute(p) &&
      ["emulator/emulator.exe", "platform-tools/adb.exe"].every((f) =>
        fs.existsSync(path.join(p, f)),
      ),
  );
  const android = env.ANDROID_USER_HOME || path.join(home, ".android");
  const avds = env.ANDROID_AVD_HOME || path.join(android, "avd");
  const devices = [];
  if (fs.existsSync(avds))
    for (const ini of fs.readdirSync(avds)) {
      if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.ini$/i.test(ini)) continue;
      try {
        const name = ini.slice(0, -4),
          file = fs.readFileSync(path.join(avds, ini), "utf8");
        const folder =
          file.match(/^path\s*=\s*(.+)$/m)?.[1].trim() ||
          path.join(avds, name + ".avd");
        const conf = fs.readFileSync(path.join(folder, "config.ini"), "utf8");
        const type =
          conf.match(
            /^tag\.id\s*=\s*(google-tv(?:-ps16k)?|android-tv)\s*$/m,
          )?.[1] ||
          conf.match(
            /^image\.sysdir\.1\s*=.*[\\/](google-tv(?:-ps16k)?|android-tv)[\\/]/m,
          )?.[1];
        if (type)
          devices.push({
            name,
            folder,
            type: type === "android-tv" ? "Android TV" : "Google TV",
          });
      } catch {
        continue;
      }
    }
  return { sdk: sdk || "", devices };
}
function parseApps(output) {
  const names = new Set();
  for (const line of output.split(/\r?\n/)) {
    const match =
      /^([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)\/[A-Za-z0-9_.$]+$/.exec(
        line.trim(),
      );
    if (match) names.add(match[1]);
  }
  return [...names].sort();
}
function createTV({
  win,
  app,
  dialog,
  shell,
  db,
  save,
  discoverSDK = discover,
  run = execute,
  start = spawn,
  listen = require("./tv-audio.cjs").listen,
  mirror = require("./tv-stream.cjs").showStream,
}) {
  let selected = "",
    serial = "",
    apps = [],
    fault = "",
    starting = 0,
    stopMirror = null,
    queue = Promise.resolve(),
    pending = 0, lastMirror = null, logs = "";
  const config = () => discoverSDK(db.sdk);
  let stopAudio, lastAudio, gain = 6;
  function detach() {
    if (stopAudio?.diagnostics) lastAudio = stopAudio.diagnostics();
    stopAudio?.();
    stopAudio = undefined;
    if (stopMirror?.diagnostics) { try { lastMirror = stopMirror.diagnostics(); } catch { /* Window may have closed. */ } }
    stopMirror?.();
    stopMirror = null;
  }
  async function adb(root, args, timeout = 7000) {
    const result = await run(
      path.join(root, "platform-tools", "adb.exe"),
      args,
      { windowsHide: true, timeout, maxBuffer: 1048576 },
    );
    return result.stdout.trim();
  }
  async function nameOf(root, id) {
    if (!/^emulator-\d{4,5}$/.test(id)) throw Error("Select a local emulator.");
    return (await adb(root, ["-s", id, "emu", "avd", "name"]))
      .split(/\r?\n/)[0]
      .trim();
  }
  async function find(root, device) {
    const list = await adb(root, ["devices"]);
    for (const m of list.matchAll(/^(emulator-\d{4,5})\s+device\s*$/gm)) {
      if ((await nameOf(root, m[1]).catch(() => "")) === device) return m[1];
    }
    return "";
  }
  async function check(root) {
    if (!root || !serial || (await nameOf(root, serial)) !== selected)
      throw Error("TV disconnected. Reconnect from Google TV.");
  }
  async function inspect() {
    const { sdk, devices } = config();
    if (!devices.some((x) => x.name === selected)) {
      selected =
        devices.find((x) => x.name === db.tvDevice)?.name ||
        devices[0]?.name ||
        "";
      serial = "";
      apps = [];
    }
    const state = {
      sdk,
      devices,
      selected,
      ready: false,
      starting: false,
      apps: [],
      fault,
    };
    if (!sdk || !selected) return state;
    const name = selected;
    const id = await find(sdk, name);
    if (name !== selected) throw Error("Device changed. Refresh.");
    if (!id) {
      serial = "";
      apps = [];
      state.starting = !!starting && Date.now() - starting < 120000;
      if (starting && !state.starting)
        state.fault =
          "Boot timed out. Check Advanced diagnostics; try Recover 1080p graphics after stopping the emulator.";
      return state;
    }
    serial = id;
    if (
      (await adb(sdk, ["-s", id, "shell", "getprop", "sys.boot_completed"])) !==
      "1"
    ) {
      state.starting = true;
      return state;
    }
    starting = 0;
    fault = "";
    const response = await adb(sdk, [
      "-s",
      id,
      "shell",
      "cmd",
      "package",
      "query-activities",
      "--brief",
      "--components",
      "-a",
      "android.intent.action.MAIN",
      "-c",
      category,
    ]);
    apps = parseApps(response);
    return { ...state, apps, ready: true, fault: "" };
  }
  async function command(key, value) {
    if (key === "volume" && serial && selected && db.audioTV === selected &&
        ["get", "up", "down"].includes(value)) {
      if (value !== "get") {
        gain = Math.min(30, Math.max(-33, gain + (value === "up" ? 3 : -3)));
        stopAudio?.gain(gain);
      }
      if (stopAudio?.retrying) return "Reconnecting TV audio…";
      if (stopAudio?.failed) return "Audio unavailable · Reopen TV";
      const route=stopAudio?.route?.() || (db.legacyAudio?"Emulator":"Android Direct");
      return "CineOS · " + route + " · " + (gain === -33 ? "Muted" : (gain > 0 ? "+" : "") + gain + " dB");
    }
    if (key === "mixer") return shell.openExternal("ms-settings:apps-volume");
    if (key === "leave") {
      detach();
      return;
    }
    if (key === "status") return inspect();
    if (key === "setup") {
      const result = await shell.openPath(
        app.isPackaged
          ? path.join(process.resourcesPath, "Setup-Google-TV.bat")
          : path.join(__dirname, "../tools/Setup-Google-TV.bat"),
      );
      if (result) throw Error(result);
      return;
    }
    if (key === "sdk") {
      const pick = await dialog.showOpenDialog(win(), {
        title: "Select your trusted Android SDK folder",
        properties: ["openDirectory"],
      });
      if (pick.canceled) return;
      const dir = pick.filePaths[0];
      if (discoverSDK(dir).sdk !== dir)
        throw Error(
          "Choose an SDK with emulator and platform-tools installed.",
        );
      db.sdk = dir;
      save();
      serial = "";
      fault = "";
      starting = 0;
      return;
    }
    const { sdk, devices } = config();
    if (key === "select") {
      if (!devices.some((x) => x.name === value))
        throw Error("Unknown TV device.");
      selected = value;
      serial = "";
      fault = "";
      starting = 0;
      apps = [];
      db.tvDevice = value;
      save();
      return;
    }
    if (!sdk || !devices.some((d) => d.name === selected))
      throw Error("Configure a Google TV device first.");
    if (key === "graphics" || key === "recover") {
      if (selected !== "CineOS_TV") throw Error("Graphics migration is only available for CineOS_TV.");
      if ((starting && Date.now()-starting<120000) || await find(sdk, selected)) throw Error("Shut down CineOS_TV before changing graphics.");
      let renderer = "swangle";
      if (key === "graphics") {
        const help = await run(path.join(sdk,"emulator","emulator.exe"),["-help-gpu"],{windowsHide:true,timeout:10000});
        const output = String(help.stdout || "") + String(help.stderr || "");
        const options = ["swiftshader", "host", "angle", "swangle", "lavapipe"].filter(x => new RegExp("\\b"+x+"\\b").test(output));
        if (!options.length) throw Error("No supported renderer was advertised.");
        const result = await dialog.showMessageBox(win(), {type:"warning", title:"TV renderer", message:"Select a renderer. Host uses hardware acceleration. SwANGLE is the recovery option; SwiftShader is also available.", buttons:[...options,"Cancel"],cancelId:options.length,defaultId:Math.max(0,options.indexOf("host"))});
        if (result.response >= options.length) return;
        renderer = options[result.response];
      }
      require("./tv-config.cjs").migrate(devices.find(d=>d.name===selected).folder,renderer);
      db.tvRenderer=renderer; db.tvRendererPolicy=2; save(); return;
    }
    if (key === "diagnostics") {
      const target = devices.find(d=>d.name===selected);
      const conf = fs.readFileSync(path.join(target.folder,"config.ini"),"utf8");
      const id = await find(sdk,selected);
      const details = ["Device: "+selected,"ADB: "+(id||"offline"),...conf.split(/\r?\n/).filter(x=>/^(hw\.(gpu\.mode|lcd\.(width|height|density)|ramSize|cpu\.ncore))\s*=/.test(x))];
      if(id) for(const args of [["getprop","sys.boot_completed"],["wm","size"],["wm","density"]]) details.push(args.join(" ")+": "+await adb(sdk,["-s",id,"shell",...args]).catch(()=>"unavailable"));
      const dimensions=stopMirror?.diagnostics?.() || lastMirror;
      const audio = stopAudio?.diagnostics?.() || lastAudio;
      if (audio) details.push("TV audio (last view): "+audio);
      details.push("Framebuffer stream (last view): "+JSON.stringify(dimensions||"not measured"),"Renderer log: "+(logs.slice(-1800)||"not captured"));
      const answer=await dialog.showMessageBox(win(),{title:"Google TV diagnostics",message:"Google TV diagnostics",detail:details.join("\n"),buttons:id?["Close","Save Android PNG"]:["Close"],defaultId:0,cancelId:0});
      if(answer.response===1 && id){const file=await dialog.showSaveDialog(win(),{defaultPath:"CineOS-Android.png",filters:[{name:"PNG",extensions:["png"]}]});if(!file.canceled && file.filePath){const result=await run(path.join(sdk,"platform-tools","adb.exe"),["-s",id,"exec-out","screencap","-p"],{encoding:"buffer",maxBuffer:20*1024*1024,timeout:15000,windowsHide:true});fs.writeFileSync(file.filePath,result.stdout);}}
      return;
    }
    if (key === "start") {
      if (starting && Date.now() - starting < 120000) return;
      if (await find(sdk, selected)) return;
      const device = selected;
      const target = devices.find(d => d.name === device);
      let launchArgs = ["-avd", device];
      if (device === "CineOS_TV") {
        // Upgrade the former software default once; subsequent explicit selections persist.
        const renderer = db.tvRendererPolicy === 2 && ["swiftshader","host","angle","swangle","lavapipe"].includes(db.tvRenderer) ? db.tvRenderer : "host";
        // AVD lock markers can survive shutdown. Do not edit a potentially live AVD.
        // The emulator owns its locks and the launch flag overrides the saved GPU mode.
        try { require("./tv-config.cjs").migrate(target.folder,renderer); }
        catch (error) { if (error.message !== "Close the emulator before changing graphics.") throw error; }
        launchArgs = [...launchArgs, "-gpu", renderer, "-no-snapshot-load", "-grpc-use-token"];
        db.tvRenderer=renderer; db.tvRendererPolicy=2; save();
      }
      fault = "";
      starting = Date.now();
      const proc = start(
        path.join(sdk, "emulator", "emulator.exe"),
        launchArgs,
        {
          cwd: path.join(sdk, "emulator"),
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
          detached: true,
        },
      );
      logs = "";
      for(const stream of [proc.stdout,proc.stderr]) stream?.on("data", chunk => { logs=(logs+chunk.toString()).slice(-12000); });
      proc.once("error", () => {
        if (device === selected) {
          fault = "Could not start the emulator. Check the SDK installation.";
          starting = 0;
        }
      });
      proc.once("exit", (code) => {
        if (device === selected && code) {
          fault =
            "Emulator exited. Check Windows Hypervisor Platform and the AVD configuration.";
          starting = 0;
        }
      });
      proc.unref();
      proc.stdout?.unref?.(); proc.stderr?.unref?.();
      return;
    }
    if (key === "text") {
      const session = stopMirror;
      if (!session?.type || !win().isFocused() || pending >= 128)
        throw Error("Return to the TV field and try again.");
      pending++;
      const type = async () => {
        if (session === stopMirror && win().isFocused()) await session.type(value);
      };
      queue = queue.then(type,type).finally(()=>pending--);
      return queue;
    }
    if (key === "key") {
      if (!Object.hasOwn(keys, value) || !serial || !win().isFocused())
        throw Error("Inactive TV control.");
      if (pending >= (stopMirror ? 128 : 4)) return;
      const session = stopMirror;
      const target = serial;
      pending++;
      const send = async () => {
        if (session === stopMirror && target === serial && win().isFocused())
          await adb(sdk, [
            "-s",
            target,
            "shell",
            "input",
            "keyevent",
            String(keys[value]),
          ]);
      };
      queue = queue.then(send, send).finally(() => pending--);
      return queue;
    }
    await check(sdk);
    const args = ["-s", serial];
    if (key === "volume") {
      if (!["get", "up", "down", "toggle", "route"].includes(value))
        throw Error("Unknown volume action.");
      if (value === "route") {
        if (stopMirror || db.audioTV!==selected) throw Error("Enable boost first.");
        db.legacyAudio=!db.legacyAudio;
        save();
        return command("volume","get");
      }
      if (value === "toggle") {
        if (stopMirror) throw Error("Return to the TV menu first.");
        db.audioTV = db.audioTV === selected ? "" : selected;
        gain = 6;
        save();
        return command("volume", "get");
      }
      // Android media volume is independent of the Electron player and Windows mixer.
      const media = [...args, "shell", "cmd", "media_session", "volume", "--stream", "3"];
      async function read() {
        const response = await adb(sdk, [...media, "--get"]).catch(() => "");
        const match = /volume is\s+(\d+)\s+in range\s*\[\s*(\d+)\s*\.\.\s*(\d+)\s*\]/i.exec(response);
        if (!match) return;
        const [, level, min, max] = match.map(Number);
        if (min <= level && level <= max && max > min && max <= 1000)
          return { level, min, max };
      }
      const before = await read();
      if (!before) {
        if (value === "up" || value === "down") {
          await adb(sdk, [...args, "shell", "input", "keyevent", value === "up" ? "24" : "25"]);
          return "Volume key sent · Level unavailable";
        }
        return "Level unavailable · Use − or +";
      }
      const { level, min, max } = before;
      const target = value === "up" ? Math.min(max, level + 1)
        : value === "down" ? Math.max(min, level - 1) : level;
      let actual = level;
      if (target !== level) {
        await adb(sdk, [...media, "--set", String(target)]);
        const after = await read();
        if (!after) return "Could not verify TV volume";
        if (after.level === level) return "Android fixed · Enable CineOS boost";
        actual = after.level;
      }
      return actual === max ? "100% · Try CineOS boost" : Math.round(100 * (actual - min) / (max - min)) + "%";
    }
    if (key === "install") {
      const pick = await dialog.showOpenDialog(win(), {
        title: "Install a trusted, compatible APK on " + selected,
        properties: ["openFile"],
        filters: [{ name: "Android package", extensions: ["apk"] }],
      });
      if (pick.canceled) return;
      const file = pick.filePaths[0];
      if (!path.isAbsolute(file) || !file.toLowerCase().endsWith(".apk"))
        throw Error("Select an APK.");
      await check(sdk);
      const result = await adb(sdk, [...args, "install", file], 180000);
      if (!/Success/.test(result))
        throw Error(
          "Installation failed. Verify the APK version and CPU architecture.",
        );
      return;
    }
    if (key === "stop") {
      detach();
      await adb(sdk, [...args, "emu", "kill"]);
      serial = "";
      apps = [];
      starting = 0;
      return;
    }
    if (key === "open") {
      if (value === "home")
        await adb(sdk, [...args, "shell", "input", "keyevent", "3"]);
      else {
        if (!apps.includes(value))
          throw Error("Refresh the list of installed TV apps.");
        const result = await adb(sdk, [
          ...args,
          "shell",
          "am",
          "start",
          "-a",
          "android.intent.action.MAIN",
          "-c",
          category,
          "-p",
          value,
        ]);
        if (/Error|Exception/.test(result))
          throw Error("Could not launch this TV app.");
      }
      return;
    }
    if (key === "view") {
      detach();
      stopMirror = await mirror(win(), sdk, serial.slice(9), selected);
      if (db.audioTV === selected) {
        lastAudio = undefined;
        const view=win(), id=serial, name=selected;
        const fallback=value=>listen(view,id.slice(9),name,value);
        const jar=path.join(app?.isPackaged?process.resourcesPath:path.join(__dirname,"../vendor"),"scrcpy","server.jar");
        try {
          stopAudio = db.legacyAudio ? fallback(gain) :
            require("./direct.cjs").direct({win:view,sdk,serial:id,name,jar,gain,adb,fallback});
        }
        catch { win().webContents.send("tv-audio", {error:"Audio unavailable · Using emulator sound"}); }
      }
      win().focus();
      return;
    }
    throw Error("Unknown Google TV command.");
  }
  return { command, detach };
}
module.exports = { discover, parseApps, createTV };
