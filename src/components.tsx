import { flushSync } from "react-dom";
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
} from "react";
import {
  ArrowLeft,
  Delete,
  ArrowBigUp,
  Clipboard,
  Space,
  Check,
  Pause,
  Play,
  SkipForward,
  SkipBack,
  Rewind,
  FastForward,
  Maximize,
  Volume1,
  Volume2,
} from "lucide-react";
import {
  clock,
  remote,
  services,
  type Item,
  type Settings,
  type Stream,
} from "./model";
export function B({ id, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      data-id={id}
      {...props}
      onMouseDown={(e) => e.currentTarget.focus({ preventScroll: true })}
    />
  );
}
export type Entry = {
  name: string;
  value?: string;
  secret?: boolean;
  done: (text: string) => void;
};
export function Keyboard({
  entry,
  settings,
}: {
  entry: Entry;
  settings: Settings;
}) {
  const field = useRef<HTMLDivElement>(null);
  const [value, set] = useState(entry.value || ""),
    [upper, caps] = useState(false),
    [symbol, symbols] = useState(false);
  const letters =
    settings.layout === "QWERTY"
      ? "qwertyuiopasdfghjklzxcvbnm.:/-"
      : "azertyuiopqsdfghjklmwxcvbn.:/-";
  const keys =
    "1234567890" +
    (symbol
      ? '!@#$%^&*()_+={}[]|;:,.<>?/~\x60"\x27\\'
      : upper
        ? letters.toUpperCase()
        : letters);
  useEffect(() => {
    if (field.current) field.current.scrollLeft = field.current.scrollWidth;
  }, [value]);
  const add = (v: string) => set((t) => (t + v).slice(0, 512));
  useLayoutEffect(() => {
    const type = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.key === "Backspace") set((v) => v.slice(0, -1));
      else if (e.key === "Enter") entry.done(value);
      else if (e.key.length === 1) add(e.key);
      else if (e.key === "Escape" || e.key.startsWith("Arrow")) {
        window.dispatchEvent(
          new CustomEvent("nav", {
            detail: e.key === "Escape" ? "b" : e.key.slice(5).toLowerCase(),
          }),
        );
      }
    };
    window.addEventListener("keydown", type, true);
    return () => window.removeEventListener("keydown", type, true);
  }, [entry, value]);
  return (
    <>
      <h2>{entry.name}</h2>
      <div className="typed" ref={field}>
        {entry.secret ? "•".repeat(value.length) : value}
        <i />
      </div>
      <div className="keys">
        {[...keys].map((k, i) => (
          <B id={"k" + i} key={i} onClick={() => add(k)}>
            {k}
          </B>
        ))}
      </div>
      <div className="line">
        <B id="caps" onClick={() => caps(!upper)}>
          <ArrowBigUp />
          {upper ? "abc" : "ABC"}
        </B>
        <B id="symbols" onClick={() => symbols(!symbol)}>
          {symbol ? "abc" : "#+="}
        </B>
        <B id="paste" onClick={async () => add(await window.cine.paste())}>
          <Clipboard />
          Paste
        </B>
        <B id="space" onClick={() => add(" ")}>
          <Space />
          Space
        </B>
        <B id="erase" onClick={() => set(value.slice(0, -1))}>
          <Delete />
        </B>
        <B id="done" className="primary" onClick={() => entry.done(value)}>
          <Check />
          Done
        </B>
      </div>
    </>
  );
}
export function Rail({
  title,
  items,
  s,
  select,
  preview,
}: {
  title: string;
  items: Item[];
  s: Settings;
  select: (i: Item) => void;
  preview: (i: Item) => void;
}) {
  const [start, shift] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = rail.current;
    function move(e: Event) {
      const first = Math.min(start, Math.max(0, items.length - count));
      const to = Math.min(
        items.length - 1,
        Math.max(0, first + (e as CustomEvent<number>).detail),
      );
      flushSync(() => shift(to));
      const b = node?.querySelector<HTMLButtonElement>(
        '[data-pos="' + to + '"]',
      );
      b?.focus({ preventScroll: true });
    }
    node?.addEventListener("slide", move);
    return () => node?.removeEventListener("slide", move);
  });
  const apps = items[0]?.kind === "App",
    wide =
      title === "Continue watching" ||
      title === "Included with CineOS" ||
      title === "Recently played";
  const count = apps
    ? 6
    : wide
      ? 4
      : Math.max(4, Math.floor(90 / (s.size + 1.25)));
  const offset = Math.min(start, Math.max(0, items.length - count));
  if (!items.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      <div
        ref={rail}
        data-count={count}
        className={"rail " + (apps ? "apps" : wide ? "wide" : "")}
        onWheel={(e) => {
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY))
            rail.current?.dispatchEvent(
              new CustomEvent("slide", { detail: Math.sign(e.deltaX) }),
            );
        }}
      >
        {items
          .slice(Math.max(0, offset - 2), offset + count + 3)
          .map((i, j) => {
            const pos = Math.max(0, offset - 2) + j;
            const [name, bg] = services[i.id] || [i.title, "#294554"];
            return (
              <B
                key={i.id}
                id={title + i.id}
                aria-label={i.title}
                data-pos={pos}
                data-item={i.id}
                className={"tile " + i.id.split("_")[0]}
                style={{
                  width: (apps ? 13.85 : wide ? 21.4 : s.size) + "vw",
                  display: pos < offset ? "none" : undefined,
                  backgroundColor: apps ? bg : undefined,
                }}
                onClick={() => select(i)}
                onFocus={() => {
                  if (pos >= offset + count) shift(pos - count + 1);
                  if (!apps) preview(i);
                }}
              >
                {apps ? (
                  <>
                    {services[i.id] ? (
                      <img src={"./" + i.id + ".svg"} alt={name} title={name} />
                    ) : (
                      <strong>{name}</strong>
                    )}
                  </>
                ) : (
                  <>
                    {(i.art || i.back) && (
                      <img
                        loading="lazy"
                        src={wide ? i.back || i.art : i.art || i.back}
                        onError={(e) => {
                          e.currentTarget.hidden = true;
                        }}
                      />
                    )}
                    <span>{i.title}</span>
                    {!!i.position && !!i.duration && (
                      <progress value={i.position} max={i.duration} />
                    )}
                  </>
                )}
              </B>
            );
          })}
      </div>
    </section>
  );
}
type PlayerProps = {
  item: Item;
  s: Settings;
  update: (s: Partial<Settings>) => void;
  save: (i: Partial<Item>) => void;
  back: () => void;
  previous?: () => void;
  next?: () => void;
  notice: (v: string) => void;
};
export function Player({
  item,
  s,
  update,
  save,
  back,
  previous,
  next,
  notice,
}: PlayerProps) {
  const ref = useRef<HTMLVideoElement>(null),
    resume = useRef(item.position || 0),
    last = useRef(0);
  const [stream, set] = useState<Stream>(),
    [error, fail] = useState(false),
    [time, tick] = useState(0),
    [paused, pause] = useState(false),
    [speed, rate] = useState(1),
    [sub, caption] = useState(-1),
    [audio, track] = useState(-1),
    [hidden, hide] = useState(false);
  const q = remote(item) ? s.quality : 0;
  const v = () => ref.current!;
  const report = (action: string, data = stream) => {
    if (!data?.session || !data.source) return;
    window.cine
      .report(
        item.id,
        action,
        resume.current,
        data.session,
        data.source,
        ref.current?.paused ?? true,
      )
      .catch(() => notice("Progress saved on this device only"));
  };
  useEffect(() => {
    let live = true;
    let active: Stream | undefined;
    fail(false);
    set(undefined);
    caption(-1);
    const promise = remote(item)
      ? window.cine.info(item.id, q, audio)
      : Promise.resolve({
          src: item.src!,
          audio: [],
          subs: item.sub ? [{ label: "Local VTT", src: item.sub }] : [],
        });
    promise
      .then((data) => {
        if (live) {
          active = data;
          set(data);
        }
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      if (active) report("/Stopped", active);
    };
  }, [item.id, q, audio]);
  useEffect(() => {
    let timer: number;
    function wake() {
      hide(false);
      clearTimeout(timer);
      if (!paused && !error) timer = window.setTimeout(() => hide(true), 3800);
    }
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("wake", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("wake", wake);
    };
  }, [paused, error]);
  useEffect(() => {
    v().volume = s.volume / 100;
  }, [s.volume]);
  function play() {
    v()
      .play()
      .catch(() => fail(true));
  }
  const duration = Number.isFinite(ref.current?.duration)
    ? v().duration
    : item.duration || 0;
  const seek = (t: number) => {
    if (!v().seekable.length) {
      notice("Seeking unavailable for this stream");
      return;
    }
    v().currentTime = Math.max(0, Math.min(t, duration));
  };
  const close = () => {
    if (resume.current)
      save({ position: resume.current, duration, last: Date.now() });
    back();
  };
  return (
    <div className={"player " + (hidden ? "hidden" : "")}>
      <video
        ref={ref}
        crossOrigin={item.id !== "orbital" ? "anonymous" : undefined}
        src={stream?.src}
        onClick={() => (v().paused ? play() : v().pause())}
        onLoadedMetadata={() => {
          if (resume.current) {
            if (v().seekable.length) v().currentTime = resume.current;
            else notice("Resume unavailable for this stream");
          }
          v().playbackRate = speed;
          report("");
          play();
        }}
        onPlay={() => pause(false)}
        onPause={() => {
          pause(true);
          if (resume.current) {
            save({ position: resume.current, duration, last: Date.now() });
            report("/Progress");
          }
        }}
        onError={() => {
          if (stream) fail(true);
        }}
        onEnded={() => {
          resume.current = 0;
          save({ position: 0, watched: true, last: Date.now() });
          if (s.autoplay && next) next();
          else back();
        }}
        onTimeUpdate={() => {
          const t = v().currentTime;
          tick(t);
          if (!t) return;
          resume.current = t;
          if (Math.abs(t - last.current) > 3) {
            last.current = t;
            save({ position: t, duration, watched: false, last: Date.now() });
            report("/Progress");
          }
        }}
      >
        {stream?.subs.map((t) => (
          <track key={t.src} kind="subtitles" src={t.src} label={t.label} />
        ))}
      </video>
      <div className="controls">
        <h2>{item.title}</h2>
        {error ? (
          <>
            <p>
              Playback unavailable. Check the file or server, then try{" "}
              {remote(item)
                ? "a different quality."
                : "a compatible Windows player."}
            </p>
            <div className="line">
              <B id="close" onClick={close}>
                <ArrowLeft />
                Back
              </B>
              {remote(item) ? (
                <B id="retry" onClick={() => update({ quality: q ? 0 : 5 })}>
                  {q ? "Try direct play" : "Try 5 Mbps"}
                </B>
              ) : (
                item.id !== "orbital" && (
                  <B
                    id="external"
                    onClick={() => window.cine.fallback(item.id)}
                  >
                    Open in Windows
                  </B>
                )
              )}
            </div>
          </>
        ) : (
          <>
            <p>
              {clock(time)} / {clock(duration)}　 {vSafe(ref.current)}　{" "}
              {q ? q + " Mbps" : "Direct play"}
            </p>
            <progress
              max={duration || 1}
              value={time}
              onClick={(e) =>
                seek(
                  (duration * e.nativeEvent.offsetX) /
                    e.currentTarget.clientWidth,
                )
              }
            />
            <div className="line">
              <B id="play" onClick={() => (v().paused ? play() : v().pause())}>
                {paused ? <Play /> : <Pause />}
              </B>
              <B id="rewind" onClick={() => seek(time - 10)}>
                <Rewind />
                10
              </B>
              <B id="forward" onClick={() => seek(time + 10)}>
                <FastForward />
                10
              </B>
              {previous && (
                <B id="prev" onClick={previous}>
                  <SkipBack />
                </B>
              )}
              {next && (
                <B id="next" onClick={next}>
                  <SkipForward />
                </B>
              )}
              <B
                id="minus"
                onClick={() => update({ volume: Math.max(0, s.volume - 10) })}
              >
                <Volume1 />
              </B>
              {s.volume}%
              <B
                id="plus"
                onClick={() => update({ volume: Math.min(100, s.volume + 10) })}
              >
                <Volume2 />
              </B>
              <B
                id="rate"
                onClick={() => {
                  const n = speed >= 2 ? 0.5 : speed + 0.25;
                  v().playbackRate = n;
                  rate(n);
                }}
              >
                {speed}×
              </B>
              <B id="full" onClick={() => window.cine.window("full")}>
                <Maximize />
              </B>
              <B id="exit" onClick={close}>
                Close
              </B>
            </div>
            <div className="line">
              {!!stream?.subs.length && (
                <B
                  id="sub"
                  onClick={() => {
                    const index = sub + 1 >= stream.subs.length ? -1 : sub + 1;
                    caption(index);
                    Array.from(v().textTracks).forEach(
                      (t, i) => (t.mode = i === index ? "showing" : "disabled"),
                    );
                  }}
                >
                  CC · {stream.subs[sub]?.label || "Off"}
                </B>
              )}
              {!!stream?.audio.length && (
                <B
                  id="audio"
                  onClick={() => {
                    const i = stream.audio.findIndex((a) => a.index === audio);
                    track(stream.audio[(i + 1) % stream.audio.length].index);
                    if (!q) update({ quality: 10 });
                  }}
                >
                  Audio ·{" "}
                  {stream.audio.find((a) => a.index === audio)?.label ||
                    "Default (switch via transcode)"}
                </B>
              )}
              {remote(item) && (
                <B
                  id="quality"
                  onClick={() =>
                    update({
                      quality: [2, 5, 10, 20, 0][[0, 2, 5, 10, 20].indexOf(q)],
                    })
                  }
                >
                  Quality · {q || "Direct"}
                </B>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
function vSafe(v: HTMLVideoElement | null) {
  return v?.videoHeight ? v.videoWidth + " × " + v.videoHeight : "";
}
