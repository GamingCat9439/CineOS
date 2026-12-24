import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  MonitorPlay,
  FolderOpen,
  RefreshCw,
  Power,
  Download,
  ChevronRight,
  Gamepad2,
} from "lucide-react";
import { B, Keyboard } from "./components";
import type { Settings, TVState } from "./model";
const names: Record<string, string> = {
  "com.google.android.youtube.tv": "YouTube",
  "com.google.android.videos": "Google TV",
  "com.netflix.ninja": "Netflix",
  "com.disney.disneyplus": "Disney+",
  "com.amazon.amazonvideo.livingroom": "Prime Video",
  "com.crunchyroll.crunchyroid": "Crunchyroll",
  "com.spotify.tv.android": "Spotify",
  "org.jellyfin.androidtv": "Jellyfin",
  "com.android.vending": "Google Play Store",
  "com.plexapp.android": "Plex",
  "tv.twitch.android.app": "Twitch",
  "com.google.android.tvlauncher": "Android TV Home",
  "com.google.android.apps.tv.launcherx": "Google TV Home",
  "com.wbd.stream": "HBO Max",
  "com.apple.atve.androidtv.appletv": "Apple TV",
};
const api = window.cine;
export function GoogleTV({
  settings,
  exit,
  control,
}: {
  settings: Settings;
  exit: () => void;
  control: { current: ((key: string) => boolean) | null };
}) {
  const [state, set] = useState<TVState>(),
    [busy, wait] = useState(false),
    [message, notify] = useState(""),
    [viewing, view] = useState(false),
    [stop, confirmStop] = useState(false);
  const live = useRef(true),
    revision = useRef(0),
    last = useRef("");
  const [typing, keyboard] = useState(false);
  useEffect(() => {
    if (typing) document.querySelector<HTMLButtonElement>(".tvKeyboard [data-id=k10]")?.focus();
  }, [typing]);
  function typeText(text: string) {
    if (!text) { keyboard(false); return; }
    void api.tv("text",text).then(()=>keyboard(false)).catch(e=>{
      showLevel(String(e).split("Error: ").pop()!.slice(0,120));
      showHud(true);
      clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(()=>showHud(false),3000);
    });
  }
  const [level, showLevel] = useState("…");
  const [hud, showHud] = useState(false);
  const audioBusy = useRef(false);
  const hideTimer = useRef<number>(0);
  async function volume(action: string) {
    if (audioBusy.current) return;
    audioBusy.current = true;
    try {
      showLevel(await api.tv("volume", action));
    } catch {
      showLevel("Volume unavailable · Refresh TV");
    } finally {
      audioBusy.current = false;
      if (live.current && viewing && action !== "get") {
        showHud(true);
        clearTimeout(hideTimer.current);
        hideTimer.current = window.setTimeout(() => showHud(false), 2200);
      }
    }
  }
  useEffect(() => {
    if (state?.ready && !viewing) void volume("get");
    return () => clearTimeout(hideTimer.current);
  }, [state, viewing]);
  const focus = () =>
    requestAnimationFrame(() => {
      const list = Array.from(
        document.querySelectorAll<HTMLButtonElement>(".tvScreen button"),
      );
      const el =
        list.find((b) => b.dataset.id === last.current) ||
        list.find((b) => b.classList.contains("primary")) ||
        list[0];
      if (!document.activeElement?.closest(".tvScreen")) el?.focus();
    });
  function error(e: unknown) {
    if (live.current) notify(String(e).split("Error: ").pop()!.slice(0, 320));
  }
  async function run(key = "status", value?: string) {
    const token = ++revision.current;
    wait(true);
    notify("");
    confirmStop(false);
    try {
      if (key !== "status") await api.tv(key, value);
      if (!live.current || revision.current !== token) return;
      if (key === "view") {
        view(true);
        return;
      }
      const result = (await api.tv("status")) as TVState;
      if (!live.current || revision.current !== token) return;
      set(result);
      if (key === "open")
        notify(
          "Opened on the emulator. Choose Watch in CineOS to use the controller here.",
        );
      if (key === "setup")
        notify("Complete setup in the Windows prompt, then choose Refresh.");
    } catch (e) {
      error(e);
    } finally {
      if (live.current && revision.current === token) {
        wait(false);
        focus();
      }
    }
  }
  useEffect(() => {
    live.current = true;
    void run();
    return () => {
      live.current = false;
      revision.current++;
      void api.tv("leave");
    };
  }, []);
  useEffect(() => {
    if (!state?.starting || busy || message || viewing) return;
    const timer = setTimeout(() => void run("status"), 3000);
    return () => clearTimeout(timer);
  }, [state, busy, message, viewing]);
  async function leave() {
    showHud(false);
    view(false);
    await api.tv("leave");
    void run();
  }
  useEffect(() => {
    control.current = (key) => {
      if (viewing) {
        if (typing) {
          if (key === "b" || key === "typing" || key === "home" || key === "menu") keyboard(false);
          return !["left","right","up","down","a"].includes(key);
        }
        if (key === "typing") { keyboard(true); return true; }
        if (key.startsWith("type:")) { typeText(key.slice(5)); return true; }
        if (key === "volup" || key === "voldown") void volume(key === "volup" ? "up" : "down");
        else if (key === "home" || key === "menu") void leave();
        else if (key === "full") void api.window("full");
        else
          void api.tv("key", key).catch(async (e) => {
            await leave();
            error(e);
          });
        return true;
      }
      if (key === "b" || key === "home") {
        if (stop) confirmStop(false);
        else exit();
        return true;
      }
      if (key === "menu") {
        if (!busy) void run();
        return true;
      }
      return busy || key === "x" || key === "y";
    };
    return () => {
      control.current = null;
    };
  });
  if (viewing)
    return (
      <div className="tvScreen tvLive" onClick={() => void leave()}>
        {typing && createPortal(
          <div className="overlay center tvKeyboard" style={{zIndex:2147483647}} onClick={e=>e.stopPropagation()}>
            <div className="panel Keyboard" data-scope="active">
              <Keyboard settings={settings} entry={{name:"Type in Google TV",done:typeText}}/>
              <B id="tvCancel" className="return" aria-label="Cancel" onClick={()=>keyboard(false)}><ArrowLeft/></B>
            </div>
          </div>,document.body)}
        {hud && createPortal(<div className="tvVolumeHud" role="status">{level}</div>, document.body)}
        Press View or Menu to return to CineOS
      </div>
    );
  return (
    <div
      className="tvScreen"
      data-scope="active"
      onFocus={(e) => {
        last.current = e.target.dataset.id || "";
      }}
    >
      <div className="tvHeading">
        <h2>
          <MonitorPlay />
          Google TV
        </h2>
        <B id="tvExit" onClick={exit}>
          <ArrowLeft />
          Back
        </B>
      </div>
      <div className="tvCols">
        <div>
          <div className="eyebrow">Android Emulator</div>
          <h1>{state?.selected || "Set up a TV"}</h1>
          <p>
            {!state?.sdk
              ? "Install Android Studio and SDK Command-line Tools (latest). Run TV setup to download Google’s emulator and TV image."
              : !state.selected
                ? "Create a Google TV device with TV setup or Android Studio Device Manager."
                : state.ready
                  ? "Open an app, then choose Watch in CineOS. Keep the emulator window restored."
                  : state.starting
                    ? "Waiting for Android to finish starting. The first boot can take several minutes."
                    : "Start Google TV with Windows audio. Keep the emulator window open."}
          </p>
          <div className="tvButtons">
            {state?.devices.length ? (
              <B
                id="tvDevice"
                disabled={busy || state.devices.length === 1}
                onClick={() =>
                  run(
                    "select",
                    state.devices[
                      (state.devices.findIndex(
                        (d) => d.name === state.selected,
                      ) +
                        1) %
                        state.devices.length
                    ].name,
                  )
                }
              >
                Device · {state.selected}
                {state.devices.length > 1 && <ChevronRight />}
              </B>
            ) : null}
            {state?.ready ? (
              <>
                <B
                  id="tvWatch"
                  disabled={busy}
                  className="primary"
                  onClick={() => run("view")}
                >
                  <MonitorPlay />
                  Watch in CineOS
                </B>
                <B
                  id="tvHome"
                  disabled={busy}
                  onClick={() => run("open", "home")}
                >
                  Open TV Home
                </B>
                <B
                  id="tvInstall"
                  disabled={busy}
                  onClick={() => run("install")}
                >
                  <Download />
                  Install APK…
                </B>
                <B
                  id="tvStop"
                  disabled={busy}
                  onClick={() => (stop ? run("stop") : confirmStop(true))}
                >
                  <Power />
                  {stop ? "Confirm shutdown" : "Shut down TV"}
                </B>
              </>
            ) : state?.sdk && state.selected && !state.starting ? (
              <B
                id="tvStart"
                disabled={busy}
                className="primary"
                onClick={() => run("start")}
              >
                <Power />
                Start emulator
              </B>
            ) : null}
            {state?.selected && <B id="tvDiagnostics" disabled={busy} onClick={() => run("diagnostics")}>Advanced diagnostics</B>}
            {state?.selected === "CineOS_TV" && !state.ready && !state.starting && <><B id="tvGraphics" disabled={busy} onClick={() => run("graphics")}>Graphics renderer</B><B id="tvRecovery" disabled={busy} onClick={() => run("recover")}>Recover 1080p graphics</B></>}
            <B id="tvRefresh" disabled={busy} onClick={() => run()}>
              <RefreshCw />
              Refresh
            </B>
          </div>
          {state?.ready && <>
            <div className="tvLevel" role="status">TV audio · {level}</div>
            <div className="tvButtons tvAudio">
              <B id="tvDown" onClick={() => volume("down")}>−</B>
              <B id="tvUp" onClick={() => volume("up")}>+</B>
              <B id="tvBoost" onClick={() => volume("toggle")}>{level.startsWith("CineOS") ? "Disable boost" : "Enable boost"}</B>
              <B id="tvMixer" onClick={() => api.tv("mixer").catch(error)}>Windows mixer</B>
            </div>
            {level.startsWith("CineOS") && <B id="tvRoute" onClick={()=>volume("route")}>{level.includes("Android Direct")?"Use emulator audio":"Use Android Direct"}</B>}
          </>}
          <p className="tvNotice" role="status">
            {busy ? "Working…" : message || state?.fault || ""}
          </p>
        </div>
        <div className="tvList">
          {state?.ready ? (
            <>
              <h3>Installed TV apps</h3>
              {!state.apps.length && (
                <p>No TV launcher entries found. Try TV Home.</p>
              )}
              {state.apps.map((id) => (
                <B
                  id={"android-" + id}
                  key={id}
                  disabled={busy}
                  onClick={() => run("open", id)}
                >
                  {names[id] || id}
                  <ChevronRight />
                </B>
              ))}
            </>
          ) : (
            <>
              <h3>Windows setup</h3>
              <p>
                Enable Windows Hypervisor Platform. Setup needs several GB of
                space and asks you to review Google’s licenses.
              </p>
            </>
          )}
          <B
            id="tvSetup"
            disabled={busy}
            className={!state?.selected ? "primary" : ""}
            onClick={() => run("setup")}
          >
            <Download />
            Run TV setup…
          </B>
          <B id="tvSDK" disabled={busy} onClick={() => run("sdk")}>
            <FolderOpen />
            Select Android SDK…
          </B>
          <p>{state?.sdk || "SDK location not detected"}</p>
          <p>
            App availability, Play Store access and protected playback depend on
            the image and provider. Use only APKs you trust.
          </p>
        </div>
      </div>
      <div className="tvHelp">
        <Gamepad2 />
        Click right stick or F2 · Type　 Stick ↑↓ or +/− · Volume　 A · Select　 B · Back　 Y · Android Home　 View · Return to
        CineOS
      </div>
    </div>
  );
}
