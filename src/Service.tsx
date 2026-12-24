import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  RotateCw,
  ExternalLink,
  Gamepad2,
  Maximize,
  ChevronLeft,
} from "lucide-react";
import { B } from "./components";
import type { Item } from "./model";
const api = window.cine;
export function Service({
  item,
  exit,
  control,
}: {
  item: Item;
  exit: () => void;
  control: { current: ((key: string) => boolean) | null };
}) {
  const [menu, setMenu] = useState(false),
    [host, setHost] = useState("Connecting…"),
    [issue, setIssue] = useState(""),
    [loading, setLoading] = useState(true);
  const youtube = item.id === "youtube";
  const [tv, setTV] = useState(false);
  const [barHidden, setBarHidden] = useState(false);
  const away = useRef(false);
  useEffect(() => {
    if (menu)
      document.querySelector<HTMLButtonElement>(".serviceMenu button")?.focus();
  }, [menu]);
  function leave() {
    if (away.current) return;
    away.current = true;
    exit();
  }
  function toggle(on: boolean) {
    setMenu(on);
    void api.service(on ? "hide" : "show");
  }
  function problem(text: string) {
    setIssue(text);
    setLoading(false);
    toggle(true);
  }
  useEffect(() => {
    const stop = api.status((id, event, value) => {
      if (item.id !== id || away.current) return;
      if (event === "bar") setBarHidden(value === "hide");
      if (event === "host") setHost(value);
      if (event === "profile") setTV(value === "tv");
      if (event === "ready") setLoading(false);
      if (event === "exit") leave();
      if (event === "menu") toggle(true);
      if (event === "blocked")
        problem(
          "This sign-in or new window needs an external browser. You can also return to the current page.",
        );
      if (event === "failed")
        problem(
          "The service could not load. Check your connection, retry or use a supported browser.",
        );
      if (event === "slow")
        problem(
          "Still waiting for the service. Resume to keep waiting or retry.",
        );
    });
    api
      .service("open", item.id)
      .catch(() =>
        problem("Could not start this service. Try an external browser."),
      );
    return () => {
      stop();
      void api.service("close");
    };
  }, [item.id]);
  useEffect(() => {
    control.current = (key) => {
      if (key === "home") {
        leave();
        return true;
      }
      if (key === "menu" || key === "y" || (key === "b" && menu)) {
        toggle(!menu);
        return true;
      }
      if (menu) return false;
      if (key === "b" && tv) void api.service("back");
      else if (key === "b") leave();
      else if (key === "full") void api.window("full");
      else void api.service(key);
      return true;
    };
    return () => {
      control.current = null;
    };
  });
  return (
    <div className="service">
      <div
        className="serviceBar"
        style={{ visibility: barHidden ? "hidden" : "visible" }}
      >
        <button onClick={leave}>
          <ArrowLeft />
          {item.title}
        </button>
        <span>
          {tv ? "TV profile" : youtube && loading ? "YouTube" : "Web fallback"}
          　·　{host}
        </span>
        <small>
          {tv
            ? "D-pad · Move　 A · Select　 B · Back　 View · Exit"
            : "Stick · Point　 A · Select　 B · Exit"}
        </small>
        <button onClick={() => toggle(!menu)}>
          <Gamepad2 /> Menu
        </button>
      </div>
      {loading && <p className="connecting">Opening {item.title}…</p>}
      {menu && (
        <div className="overlay center">
          <div data-scope="active" className="panel serviceMenu">
            <h2>{item.title}</h2>
            <p>
              {issue ||
                (tv
                  ? "YouTube’s TV address is open with the Smart TV browser profile."
                  : "Web fallback inside CineOS. Sign-in, DRM and playback depend on this service.")}
            </p>
            <p>
              {tv ? (
                "Use the D-pad and A to navigate. B goes back. Press View to leave YouTube."
              ) : (
                <>
                  Left stick moves the pointer. A clicks or selects. D-pad sends
                  arrows. LB / RB cycle links. LT / RT scroll. X sends Space. B
                  leaves the service.
                </>
              )}
            </p>
            <B
              id="resumeService"
              className="primary"
              onClick={() => toggle(false)}
            >
              Resume
            </B>
            {youtube && (
              <B
                id="switchProfile"
                onClick={() => {
                  setIssue("");
                  setLoading(true);
                  setTV(false);
                  toggle(false);
                  void api.service(tv ? "desktop" : "tv");
                }}
              >
                {tv ? "Switch to desktop layout" : "Try Smart TV layout"}
              </B>
            )}
            <B
              id="pageBack"
              onClick={() => {
                toggle(false);
                void api.service("back");
              }}
            >
              <ChevronLeft />
              Previous page
            </B>
            <B
              id="reloadService"
              onClick={() => {
                setIssue("");
                setLoading(true);
                toggle(false);
                void api.service("reload");
              }}
            >
              <RotateCw />
              Retry from start
            </B>
            <B id="serviceFull" onClick={() => api.window("full")}>
              <Maximize />
              Toggle fullscreen
            </B>
            <B
              id="inBrowser"
              onClick={async () => {
                await api.launch(item.id);
                leave();
              }}
            >
              <ExternalLink />
              Open in default browser
            </B>
            <B id="exitService" onClick={leave}>
              <ArrowLeft />
              Return to CineOS
            </B>
          </div>
        </div>
      )}
    </div>
  );
}
