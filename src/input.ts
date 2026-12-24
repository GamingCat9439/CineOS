import { useEffect, useRef } from "react";
import type { Settings } from "./model";
export const directions = ["left", "right", "up", "down"];
type Rect = { left: number; top: number; width: number; height: number };
export function nearest(rects: Rect[], from: number, direction: string) {
  const axis = directions.indexOf(direction),
    vertical = axis >= 2;
  const center = (r: Rect) => [r.left + r.width / 2, r.top + r.height / 2];
  const origin = center(rects[from]);
  let best = Infinity,
    index = from;
  rects.forEach((r, i) => {
    const pos = center(r),
      major = vertical ? 1 : 0;
    const distance = (pos[major] - origin[major]) * (axis % 2 ? 1 : -1);
    if (distance < 3) return;
    const cross = Math.abs(pos[1 - major] - origin[1 - major]);
    const overlap = vertical
      ? (r.width + rects[from].width) / 2
      : (r.height + rects[from].height) / 2;
    const score = distance + cross * 0.45 + Math.max(0, cross - overlap) * 4;
    if (score < best) {
      best = score;
      index = i;
    }
  });
  return index;
}
export function steps(pad: Pick<Gamepad, "buttons" | "axes">, dead: number) {
  const result = pad.buttons.flatMap((b, i) =>
    b.pressed || b.value > 0.55 ? [i] : [],
  );
  const [x, y] = pad.axes;
  if (Math.max(Math.abs(x), Math.abs(y)) > dead)
    result.push(
      Math.abs(x) > Math.abs(y) ? (x < 0 ? 14 : 15) : y < 0 ? 12 : 13,
    );
  return [...new Set(result)];
}
let ctx: AudioContext | undefined;
export function tone(s: Settings, action: string) {
  if (!s.sounds || !s.sound) return;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  const o = ctx.createOscillator(),
    v = ctx.createGain(),
    now = ctx.currentTime;
  const f =
    (
      { a: 660, b: 330, menu: 530, connect: 880, error: 175 } as Record<
        string,
        number
      >
    )[action] || 430;
  o.frequency.value = f;
  o.frequency.exponentialRampToValueAtTime(f * 1.14, now + 0.07);
  v.gain.setValueAtTime(0.0001, now);
  v.gain.exponentialRampToValueAtTime(s.sound * 0.0012, now + 0.008);
  v.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
  o.connect(v).connect(ctx.destination);
  o.start();
  o.stop(now + 0.1);
}
export function useInput(
  s: Settings,
  command: (key: string, index?: number) => void,
  notify: (message: string) => void,
  service = false,
) {
  const current = useRef({ s, command, notify, service });
  current.current = { s, command, notify, service };
  useEffect(() => {
    const keys: Record<string, string> = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
      Enter: "a",
      " ": "a",
      Escape: "b",
      Backspace: "b",
      Home: "home",
      PageUp: "lt",
      PageDown: "rt",
      "[": "lb",
      "]": "rb",
      x: "x",
      y: "y",
      ContextMenu: "menu",
      F10: "menu",
      F11: "full",
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (["+", "=", "-"].includes(e.key) && document.querySelector(".tvLive")) {
        e.preventDefault();
        if (!e.repeat) current.current.command(e.key === "-" ? "voldown" : "volup");
        return;
      }
      if (document.querySelector(".tvLive")) {
        const tvKey = e.key === "F2" ? "typing" : e.key === "Backspace" ? "erase"
          : e.key === "Enter" ? "enter" : e.key.length === 1 ? "type:" + e.key : "";
        if (tvKey) {
          e.preventDefault();
          if (!e.repeat || tvKey === "erase" || tvKey.startsWith("type:")) current.current.command(tvKey);
          return;
        }
      }
      const action = keys[e.key];
      if (action) {
        e.preventDefault();
        if (!e.repeat || directions.includes(action))
          current.current.command(action);
      }
    };
    let frame = 0,
      lastMove = 0;
    const held = new Map<string, number>();
    const poll = (time: number) => {
      frame = requestAnimationFrame(poll);
      if (
        document.hidden ||
        (!document.hasFocus() && !current.current.service)
      ) {
        held.clear();
        return;
      }
      const { s, command } = current.current,
        seen = new Set<string>();
      for (const pad of navigator.getGamepads?.() || []) {
        if (!pad) continue;
        const tilt = pad.axes[3] || 0;
        if (Math.abs(tilt) > Math.max(0.65, s.dead / 100) && document.querySelector(".tvLive")) {
          const key = pad.index + ":volume";
          seen.add(key);
          if (!held.has(key)) command(tilt < 0 ? "volup" : "voldown");
          held.set(key, Infinity);
        }
        const pointing =
          current.current.service && !document.querySelector(".serviceMenu");
        if (pointing && time - lastMove >= 16) {
          const [x = 0, y = 0] = pad.axes;
          const speed = Math.min(36, time - lastMove) / 1100;
          lastMove = time;
          const delta = (v: number) =>
            Math.abs(v) > s.dead / 100 ? v * Math.abs(v) * speed : 0;
          if (delta(x) || delta(y))
            void window.cine.service("move", undefined, delta(x), delta(y));
        }
        for (const i of steps(
          pointing ? { buttons: pad.buttons, axes: [0, 0] } : pad,
          s.dead / 100,
        )) {
          const key = pad.index + ":" + i,
            action = i === 11 && document.querySelector(".tvLive") ? "typing" : s.map[i];
          seen.add(key);
          if (!action) continue;
          const next = held.get(key);
          if (next === undefined || time >= next) {
            held.set(
              key,
              directions.includes(action) || ["lt", "rt"].includes(action)
                ? time + (next ? 120 : 380)
                : Infinity,
            );
            command(action, i);
            if (s.rumble && next === undefined)
              pad.vibrationActuator
                ?.playEffect("dual-rumble", {
                  duration: 38,
                  weakMagnitude: s.rumble / 100,
                  strongMagnitude: 0,
                })
                .catch(() => {});
          }
        }
      }
      for (const key of held.keys()) if (!seen.has(key)) held.delete(key);
    };
    const status = (e: GamepadEvent) => {
      tone(current.current.s, "connect");
      current.current.notify(
        e.type === "gamepadconnected"
          ? "Controller connected"
          : "Controller disconnected · Reconnect or use arrow keys",
      );
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("gamepadconnected", status);
    window.addEventListener("gamepaddisconnected", status);
    frame = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("gamepadconnected", status);
      window.removeEventListener("gamepaddisconnected", status);
    };
  }, []);
}
