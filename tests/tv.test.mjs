import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { EventEmitter } from "node:events";
import { createTV, discover, parseApps } from "../desktop/tv.cjs";
import { thumbnailProperties } from "../desktop/tv-window.cjs";
test("SDK discovery includes TV images only", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tv-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const f of ["emulator/emulator.exe", "platform-tools/adb.exe"]) {
    const file = path.join(root, f);
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, "");
  }
  for (const [name, tag] of [
    ["CineOS_TV", "google-tv"],
    ["TV", "android-tv"],
    ["Phone", "google_apis"],
  ]) {
    const dir = path.join(root, name + ".avd");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(root, name + ".ini"), "path=" + dir + "\r\n");
    fs.writeFileSync(path.join(dir, "config.ini"), "tag.id = " + tag + "\r\n");
  }
  const result = discover(root, { ANDROID_AVD_HOME: root });
  assert.equal(result.sdk, root);
  assert.deepEqual(
    result.devices.map((d) => d.name),
    ["CineOS_TV", "TV"],
  );
});
test("TV packages are limited to parsed launcher components", () => {
  assert.deepEqual(
    parseApps(
      "2 activities found:\norg.app/.Main\norg.app/.Alt\norg.app;bad/.Bad\n",
    ),
    ["org.app"],
  );
});
test("TV boot, local targeting, install, launch, controller, view and shutdown", async () => {
  let booted = false,
    detached = false;
  const calls = [];
  const tv = createTV({
    win: () => ({ focus() {}, isFocused: () => true }),
    db: {},
    save() {},
    discoverSDK: () => ({ sdk: "/sdk", devices: [{ name: "LivingRoom" }] }),
    dialog: {
      showOpenDialog: async () => ({
        filePaths: [path.resolve("example.apk")],
      }),
    },
    start: (_file, args) => {
      assert.deepEqual(args, ["-avd", "LivingRoom"]);
      booted = true;
      return Object.assign(new EventEmitter(), { unref() {} });
    },
    mirror: (_win, _root, port) => {
      assert.equal(port, "5556");
      return () => {
        detached = true;
      };
    },
    run: async (_file, args) => {
      calls.push(args);
      if (args[0] === "devices")
        return {
          stdout:
            "List of devices attached\nUSBphone\tdevice\nemulator-5554\tdevice\n" +
            (booted ? "emulator-5556\tdevice\n" : ""),
        };
      assert.equal(args[0], "-s");
      if (args.includes("name"))
        return {
          stdout:
            args[1] === "emulator-5556" ? "LivingRoom\r\nOK" : "Other\nOK",
        };
      assert.equal(args[1], "emulator-5556");
      if (args.includes("getprop")) return { stdout: "1" };
      if (args.includes("query-activities")) return { stdout: "org.app/.Main" };
      return { stdout: "Success" };
    },
  });
  const cmd = tv.command;
  assert.equal((await cmd("status")).ready, false);
  await cmd("start");
  assert.deepEqual((await cmd("status")).apps, ["org.app"]);
  await assert.rejects(cmd("open", "org.other"));
  await assert.rejects(cmd("key", "shell"));
  await cmd("install");
  await cmd("open", "org.app");
  assert.equal(calls.at(-1).at(-1), "org.app");
  await cmd("view");
  await cmd("key", "a");
  assert.deepEqual(calls.at(-1).slice(-3), ["input", "keyevent", "23"]);
  await cmd("leave");
  assert(detached);
  await cmd("stop");
  assert.equal(calls.at(-1).at(-1), "kill");
});
test("DWM preserves 16:9 on wider displays and sets the packed flags", () => {
  const b = thumbnailProperties(2560, 1080, 1920, 1080);
  assert.equal(b.length, 45);
  assert.equal(b.readInt32LE(4), 320);
  assert.equal(b.readInt32LE(12), 2240);
  assert.equal(b.readInt32LE(37), 1);
  assert.equal(b.readInt32LE(41), 1);
});
test('safe graphics migration preserves unrelated settings and userdata', async t => {
  const {migrate} = await import('../desktop/tv-config.cjs');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cineos-config-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const original='image.sysdir.1=system-images/android-36/google-tv/x86_64/\r\nhw.gpu.mode=host\r\nhw.lcd.width=3840\r\n';
  fs.writeFileSync(path.join(folder,'config.ini'),original);
  fs.writeFileSync(path.join(folder,'userdata-qemu.img'),'keep');
  migrate(folder);
  const result=fs.readFileSync(path.join(folder,'config.ini'),'utf8');
  assert.match(result,/hw.gpu.mode=swiftshader/);
  assert.match(result,/hw.lcd.width=1920/);
  assert.match(result,/image.sysdir.1=system-images/);
  assert.equal(fs.readFileSync(path.join(folder,'userdata-qemu.img'),'utf8'),'keep');
  const backup=fs.readdirSync(folder).find(x=>x.endsWith('.bak'));
  assert.equal(fs.readFileSync(path.join(folder,backup),'utf8'),original);
  fs.mkdirSync(path.join(folder,"hardware-qemu.ini.lock"));
  migrate(folder);
  assert.throws(()=>migrate(folder,"host"),/Close the emulator/);
  assert.equal(fs.readdirSync(folder).filter(x=>x.endsWith('.bak')).length,1);
});
test('managed launch uses audio-compatible windowed host rendering and never wipes data', async t => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cineos-launch-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  fs.writeFileSync(path.join(folder,'config.ini'),'tag.id=google-tv\n');
  const tv=createTV({win:()=>({}),db:{},save(){},discoverSDK:()=>({sdk:'/sdk',devices:[{name:'CineOS_TV',folder}]}),run:async()=>({stdout:'List of devices attached\n'}),start:(_file,args)=>{assert.deepEqual(args,['-avd','CineOS_TV','-gpu','host','-no-snapshot-load','-grpc-use-token']);return Object.assign(new EventEmitter(),{unref(){}});}});
  await tv.command('status'); await tv.command('start');
  assert.match(fs.readFileSync(path.join(folder,'config.ini'),'utf8'),/hw.gpu.mode=host/);
});
test('recovery persists SwANGLE across managed launches', async t => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cineos-recovery-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  fs.writeFileSync(path.join(folder,'config.ini'),'tag.id=google-tv\n');
  const db={tvRenderer:'swiftshader'};
  const tv=createTV({win:()=>({}),db,save(){},discoverSDK:()=>({sdk:'/sdk',devices:[{name:'CineOS_TV',folder}]}),run:async()=>({stdout:'List of devices attached\n'}),start:(_file,args)=>{assert.deepEqual(args,['-avd','CineOS_TV','-gpu','swangle','-no-snapshot-load','-grpc-use-token']);return Object.assign(new EventEmitter(),{unref(){}});}});
  await tv.command('status'); await tv.command('recover'); await tv.command('start');
  assert.equal(db.tvRenderer,'swangle'); assert.equal(db.tvRendererPolicy,2);
  assert.match(fs.readFileSync(path.join(folder,'config.ini'),'utf8'),/hw.gpu.mode=swangle/);
});

test('stale lock markers do not block launch or modify locked config', async t => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cineos-lock-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const original='tag.id=google-tv\nhw.gpu.mode=swangle\n';
  fs.writeFileSync(path.join(folder,'config.ini'),original);
  fs.mkdirSync(path.join(folder,'hardware-qemu.ini.lock'));
  let launched=false;
  const tv=createTV({win:()=>({}),db:{},save(){},discoverSDK:()=>({sdk:'/sdk',devices:[{name:'CineOS_TV',folder}]}),run:async()=>({stdout:'List of devices attached\n'}),start:(_file,args)=>{launched=true;assert.equal(args[3],'host');return Object.assign(new EventEmitter(),{unref(){}});}});
  await tv.command('status'); await tv.command('start');
  assert.ok(launched); assert.equal(fs.readFileSync(path.join(folder,'config.ini'),'utf8'),original);
  assert.ok(fs.existsSync(path.join(folder,'hardware-qemu.ini.lock')));
});
test("TV media controls verify changes on the selected emulator only", async () => {
  let level = 3, fixed = false, readable = true, name = "CineOS_TV";
  const writes = [], keys = [];
  const tv = createTV({
    db: {}, save() {},
    discoverSDK: () => ({ sdk: "/sdk", devices: [{ name: "CineOS_TV" }] }),
    run: async (_, args) => {
      if (args[0] === "devices") return {stdout:"emulator-5554 device"};
      assert.deepEqual(args.slice(0,2), ["-s","emulator-5554"]);
      if (args.includes("name")) return {stdout:name};
      if (args.includes("getprop")) return {stdout:"1"};
      if (args.includes("media_session")) {
        assert.deepEqual(args.slice(2,8), ["shell","cmd","media_session","volume","--stream","3"]);
        if (args.includes("--set")) {
          writes.push(args.at(-1));
          if (!fixed) level = Number(args.at(-1));
        }
        if (readable) return {stdout:"[V] volume is "+level+" in range [0..15]"};
      }
      if (args.includes("keyevent")) keys.push(args.at(-1));
      return {stdout:""};
    }
  });
  const volume = action => tv.command("volume",action);
  await tv.command("status");
  assert.equal(await volume("get"),"20%");
  assert.deepEqual(writes,[]);
  level = 12;
  await volume("up");
  await volume("get");
  await volume("down");
  assert.deepEqual(writes,["13","12"]);
  fixed = true;
  assert.match(await volume("up"),/fixed/);
  assert.match(await volume("toggle"),/\+6 dB/);
  assert.match(await volume("route"),/Emulator/);
  assert.match(await volume("route"),/Android Direct/);
  for(let i=0;i<9;i++) await volume("up");
  assert.match(await volume("get"),/\+30 dB/);
  await volume("toggle");
  level = 15;
  assert.match(await volume("up"),/100%/);
  readable = false;
  await volume("get");
  await volume("down");
  assert.deepEqual(keys,["25"]);
  assert.equal(writes.length,3);
  await assert.rejects(volume("100"),/Unknown/);
  name = "Other";
  await assert.rejects(volume("up"),/disconnected/);
});
