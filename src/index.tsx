import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Settings2,
  Settings as Cog,
  Play,
  Info,
  ArrowLeft,
  Heart,
  Plus,
  ChevronRight,
  Gamepad2,
  Monitor,
  Power,
  Check,
  SlidersHorizontal,
  Folder,
  Wifi,
  WifiOff,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  defaults,
  feature,
  read,
  remote,
  services,
  themes,
  themeOptions,
  validate,
  clock,
  type Item,
  type Settings,
  type Catalog,
} from "./model";
import { directions, nearest, tone, useInput } from "./input";
import { B, Keyboard, Player, Rail, type Entry } from "./components";
import { Service } from "./Service";
import { GoogleTV } from "./GoogleTV";
import "./style.css";
const api = window.cine,
  tabs = ["Home", "Movies", "Shows", "Apps", "Library"];
const active = () => document.activeElement as HTMLElement;
const buttons = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-scope="active"] button:not(:disabled)',
    ),
  ).filter((b) => b.offsetWidth);
const initial = { folders: [], servers: [], apps: [], images: [] };
const builtin = Object.entries(services).map(([id, [title]]) => ({
  id,
  title,
  kind: "App",
}));
const labels = [
  "A",
  "B",
  "X",
  "Y",
  "LB",
  "RB",
  "LT",
  "RT",
  "View",
  "Menu",
  "",
  "",
  "D-pad up",
  "D-pad down",
  "D-pad left",
  "D-pad right",
];
type Page = {
  name: string;
  item?: Item;
  entry?: Entry;
  children?: Item[];
  focus?: string;
};
function App() {
  const [s, setS] = useState<Settings>(() => {
      const saved = read<Partial<Settings>>("settings", {});
      const prefs = { ...defaults, ...saved };
      // Upgrade the original all-services preset without changing a curated row.
      const original = defaults.favorites.filter((id) => id !== "crunchyroll");
      if (
        saved.favorites?.length === original.length &&
        original.every((id) => prefs.favorites.includes(id))
      )
        prefs.favorites = defaults.favorites;
      return prefs;
    }),
    [tab, setTab] = useState(0),
    [stack, pages] = useState<Page[]>(() =>
      s.ready ? [] : [{ name: "Welcome" }],
    );
  const [catalog, store] = useState<Catalog>(initial),
    [local, setLocal] = useState<Item[]>([]),
    [online, setOnline] = useState<Record<string, Item[]>>({}),
    [edits, edit] = useState<Record<string, Partial<Item>>>(() =>
      read("edits", {}),
    );
  const [hero, preview] = useState(feature),
    [toast, msg] = useState(""),
    [now, time] = useState(new Date()),
    [query, search] = useState(""),
    [busy, wait] = useState(false),
    [remap, bind] = useState(-1),
    [connected, network] = useState(navigator.onLine),
    [splash, logo] = useState(true);
  const history = useRef<Record<string, string>>({}),
    timer = useRef(0),
    target = useRef(""),
    revision = useRef(0),
    home = useRef<HTMLDivElement>(null);
  const top = stack.at(-1),
    name = top?.name || "",
    i = top?.item;
  const update = (patch: Partial<Settings>) =>
    setS((prev) => ({ ...prev, ...patch }));
  function notify(text: string) {
    msg(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => msg(""), 4400);
  }
  function error(reason: unknown) {
    tone(s, "error");
    notify(
      String(reason).split("Error: ").pop() || "Request failed. Try again.",
    );
  }
  async function task(fn: () => Promise<void>) {
    wait(true);
    try {
      await fn();
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  }
  function patch(id: string, change: Partial<Item>) {
    edit((old) => ({ ...old, [id]: { ...old[id], ...change } }));
  }
  async function refresh() {
    const n = ++revision.current;
    const c = await api.state();
    if (n !== revision.current) return;
    store(c);
    setOnline((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([id]) =>
          c.servers.some((x) => x.id === id),
        ),
      ),
    );
    for (const server of c.servers)
      api
        .list(server.id)
        .then((items) => {
          if (n === revision.current)
            setOnline((prev) => ({ ...prev, [server.id]: items }));
        })
        .catch(error);
    await rescan();
  }
  async function rescan() {
    const result = await api.scan();
    setLocal(result.items);
    if (result.errors.length)
      notify("Folder unavailable · " + result.errors[0]);
  }
  useEffect(() => {
    const t = setTimeout(() => logo(false), s.motion ? 1050 : 10);
    const interval = setInterval(() => time(new Date()), 15000);
    const status = () => network(navigator.onLine);
    const rejected = (e: PromiseRejectionEvent) => {
      e.preventDefault();
      error(e.reason);
    };
    window.addEventListener("online", status);
    window.addEventListener("offline", status);
    window.addEventListener("unhandledrejection", rejected);
    const stop = api.changed(rescan);
    void refresh();
    return () => {
      stop();
      clearInterval(interval);
      clearTimeout(t);
      window.removeEventListener("online", status);
      window.removeEventListener("offline", status);
      window.removeEventListener("unhandledrejection", rejected);
    };
  }, []);
  useEffect(() => localStorage.setItem("settings", JSON.stringify(s)), [s]);
  useEffect(
    () => localStorage.setItem("edits", JSON.stringify(edits)),
    [edits],
  );
  useEffect(() => {
    void api.cache(s.cache);
  }, [s.cache]);
  const apps = useMemo(
    () => [...builtin, ...catalog.apps.map((a) => ({ ...a, kind: "App" }))],
    [catalog],
  );
  const items = useMemo(
    () =>
      [...local, ...Object.values(online).flat(), feature].map((x) => ({
        ...x,
        ...edits[x.id],
      })),
    [local, online, edits],
  );
  const picked = (x: Item) => ({ ...x, ...edits[x.id] });
  const all = useMemo(() => [...items, ...apps], [items, apps]);
  const rows = useMemo(() => {
    const latest = items
      .filter((x) => x.id !== feature.id)
      .sort((a, b) => (b.created || 0) - (a.created || 0));
    const played = items
      .filter((x) => x.last || x.position)
      .sort((a, b) => (b.last || 0) - (a.last || 0));
    const movies = latest.filter((x) => x.kind === "Movie"),
      shows = latest.filter((x) => x.kind === "Series"),
      episodes = latest
        .filter((x) => x.kind === "Episode")
        .sort((a, b) =>
          a.title.localeCompare(b.title, undefined, { numeric: true }),
        );
    const favorites = items.filter((x) => x.favorite),
      favApps = apps.filter((x) => s.favorites.includes(x.id));
    const suggest = (list: Item[]) =>
      list
        .filter((x) => !x.watched)
        .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite))
        .slice(0, 30);
    const homeRows: Record<string, Item[]> = {
      "Continue watching": played.filter((x) => x.position && !x.watched),
      "Favorite apps": favApps,
      "Recently added": latest,
      "Recommended movies": suggest(movies),
      "Recommended shows": suggest(shows),
      "Local media": latest.filter((x) => !remote(x)),
      "Recently played": played,
      Favorites: favorites,
      "Included with CineOS": items.filter((x) => x.id === feature.id),
    };
    return [
      Object.fromEntries(
        s.order
          .filter((k) => !s.hidden.includes(k))
          .map((k) => [k, homeRows[k]]),
      ),
      {
        Movies: movies,
        Collections: latest.filter((x) => x.kind === "BoxSet"),
      },
      { Series: shows, Episodes: episodes },
      { Applications: apps },
      {
        Favorites: favorites,
        "Local media": homeRows["Local media"],
        "All titles": items,
      },
    ][tab] as Record<string, Item[]>;
  }, [tab, items, apps, s.favorites, s.order, s.hidden]);
  const h = picked(
    items.find((x) => x.id === hero.id) ||
      (hero.id.includes("_") &&
      catalog.servers.some((x) => x.id === hero.id.split("_")[0])
        ? hero
        : feature),
  );
  function remember() {
    return active()?.dataset.id || "";
  }
  function open(next: string, item?: Item, entry?: Entry, children?: Item[]) {
    msg("");
    const focus = remember();
    pages((old) => [...old, { name: next, item, entry, focus, children }]);
  }
  function back() {
    msg("");
    if (remap >= 0) {
      bind(-1);
      return;
    }
    if (!top) {
      if (tab) moveTab(0);
      else {
        home.current?.scrollTo(0, 0);
        buttons()
          .find((x) => x.dataset.id === "hero")
          ?.focus();
      }
      return;
    }
    if (name === "Welcome") update({ ready: true });
    target.current = top.focus || "";
    pages((old) => old.slice(0, -1));
  }
  function moveTab(n: number) {
    if (!s.ready) return;
    if (!top) history.current[tab] = remember();
    target.current = history.current[n] || "tab" + n;
    bind(-1);
    pages([]);
    setTab(n);
    home.current?.scrollTo(0, 0);
    const pool = items.filter((x) =>
      n === 1
        ? x.kind === "Movie"
        : n === 2
          ? ["Episode", "Series"].includes(x.kind)
          : x.id !== "orbital",
    );
    preview(
      n === 3
        ? feature
        : pool.find((x) => x.position && !x.watched) || pool[0] || feature,
    );
  }
  function focus(b?: HTMLElement) {
    if (!b) return;
    b.focus({ preventScroll: true });
    const rail = b.closest("section");
    if (rail && b.closest(".shelves")) {
      const box = home.current!;
      if (
        rail.getBoundingClientRect().bottom >
          box.getBoundingClientRect().bottom + 2 ||
        rail.offsetTop < box.scrollTop
      )
        box.scrollTo({ top: rail.offsetTop, behavior: "instant" });
    } else if (b.closest(".panel"))
      b.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "instant",
      });
  }
  useLayoutEffect(() => {
    const list = buttons();
    if (!list.length) return;
    const needed = target.current;
    if (needed || !list.includes(active())) {
      target.current = "";
      focus(
        list.find((b) => b.dataset.id === needed) ||
          list.find((b) => b.dataset.id === "hero") ||
          list[0],
      );
    }
  });
  function type(
    name: string,
    done: (text: string) => void,
    value = "",
    secret = false,
  ) {
    open("Keyboard", undefined, {
      name,
      value,
      secret,
      done: (text) => {
        pages((prev) => prev.slice(0, -1));
        done(text);
      },
    });
  }
  const control = useRef<((key: string) => boolean) | null>(null);
  function select(x: Item) {
    if (x.kind === "App") {
      if (x.id === "jellyfin") {
        open("Jellyfin", x);
        return;
      }
      if (Object.hasOwn(services, x.id)) {
        open("Service", x);
        return;
      }
      void task(async () => {
        await api.launch(x.id);
        notify("External app opened · Alt + Tab returns to CineOS");
      });
      return;
    }
    if (x.folder) {
      void task(async () => {
        const children = await api.list(x.id);
        open("Collection", x, undefined, children);
      });
      return;
    }
    open("Details", x);
  }
  function options() {
    const id = active()?.dataset.item;
    const x = all.find((x) => x.id === id) || h;
    if (x.kind === "App") open("App options", x);
    else open("Details", x);
  }
  function nav(key: string, index?: number) {
    if ((name === "Service" || name === "Google TV") && control.current?.(key))
      return;
    if (remap >= 0 && index !== undefined) {
      const map = [...s.map];
      [map[remap], map[index]] = [map[index], map[remap]];
      update({ map });
      bind(-1);
      return;
    }
    if (key === "full") {
      void api.window("full");
      return;
    }
    if (busy) return;
    window.dispatchEvent(new Event("wake"));
    tone(s, key);
    if (key === "b") {
      if (name === "Player") {
        buttons()
          .find((b) => ["exit", "close"].includes(b.dataset.id || ""))
          ?.click();
      } else back();
      return;
    }
    if (key === "home" && s.ready) {
      moveTab(0);
      target.current = "hero";
      focus(buttons().find((b) => b.dataset.id === "hero"));
      return;
    }
    if (name !== "Keyboard" && name !== "Service") {
      if (key === "y") {
        if (name === "Quick settings") back();
        else open("Quick settings");
        return;
      }
      if (
        key === "x" &&
        name !== "Search" &&
        !stack.some((p) => p.name === "Player")
      ) {
        startSearch();
        return;
      }
      if (!top && key === "menu") {
        options();
        return;
      }
      if (!top && ["lb", "rb"].includes(key)) {
        moveTab((tab + (key === "lb" ? 4 : 1)) % 5);
        return;
      }
    }
    if (name === "Player" && key === "menu") {
      open("Playback");
      return;
    }
    const list = buttons(),
      pos = list.indexOf(active());
    if (pos < 0) {
      focus(list[0]);
      return;
    }
    if (key === "a") {
      active().click();
      return;
    }
    if (["lt", "rt"].includes(key)) {
      const rail = active().closest<HTMLElement>(".rail");
      if (rail) {
        rail.dispatchEvent(
          new CustomEvent("slide", {
            detail: (key === "lt" ? -1 : 1) * Number(rail.dataset.count),
          }),
        );
        return;
      }
      key = key === "lt" ? "up" : "down";
    }
    if (!directions.includes(key)) return;
    const rail = active().closest(".rail");
    if (rail && ["left", "right"].includes(key)) {
      const left = key === "left",
        b = list[pos + (left ? -1 : 1)];
      if (rail.contains(b)) focus(b);
      else if (left)
        rail.dispatchEvent(new CustomEvent("slide", { detail: -1 }));
      return;
    }
    const next = nearest(
      list.map((b) => b.getBoundingClientRect()),
      pos,
      key,
    );
    focus(list[next]);
  }
  useInput(s, nav, notify, name === "Service");
  useEffect(() => {
    const listener = (e: Event) => nav((e as CustomEvent).detail);
    window.addEventListener("nav", listener);
    return () => window.removeEventListener("nav", listener);
  });
  function enterSearch() {
    type(
      "Search CineOS",
      (value) => {
        search(value.trim());
        if (value.trim())
          update({
            recent: [
              value.trim(),
              ...s.recent.filter((x) => x !== value),
            ].slice(0, 8),
          });
      },
      query,
    );
  }
  function startSearch() {
    open("Search");
    enterSearch();
  }
  function server() {
    type(
      "Server URL · Use HTTPS for privacy",
      (url) => {
        if (url && url !== "https://")
          type("Username", (user) => {
            if (user)
              type(
                "Password",
                (password) =>
                  void task(async () => {
                    await api.connect(url.trim(), user, password);
                    await refresh();
                    notify("Connected to Jellyfin");
                  }),
                "",
                true,
              );
          });
      },
      "https://",
    );
  }
  async function choose(kind: string) {
    const id = await api.choose(kind);
    if (!id) return;
    if (kind === "wallpaper")
      update({ background: "Wallpaper", wall: Date.now() });
    if (kind === "poster" && i) patch(i.id, { art: "cine://local/" + id });
    await refresh();
  }
  function toggle(id: string) {
    update({
      favorites: s.favorites.includes(id)
        ? s.favorites.filter((x) => x !== id)
        : [...s.favorites, id],
    });
  }
  function cycle<K extends keyof Settings>(
    key: K,
    label: string,
    values: Settings[K][],
    suffix = "",
  ) {
    const val = s[key];
    return (
      <B
        id={key}
        key={key}
        onClick={() =>
          update({ [key]: values[(values.indexOf(val) + 1) % values.length] })
        }
      >
        {label}
        <em>
          {typeof val === "boolean"
            ? val
              ? "On"
              : "Off"
            : String(val) + suffix}
        </em>
      </B>
    );
  }
  const theme = cycle("theme", "Theme", Object.keys(themes)),
    full = (
      <B id="full" onClick={() => api.window("full")}>
        <Monitor />
        Toggle fullscreen
      </B>
    );
  const pads = Array.from(navigator.getGamepads?.() || []).filter(
    Boolean,
  ).length;
  const pad = (
    <p>
      <Gamepad2 />{" "}
      {pads ? pads + " connected" : "Press a controller button to connect"}
    </p>
  );
  const connect = (
    <B id="server" onClick={server}>
      <Plus />
      Add Jellyfin server
    </B>
  );
  const addFolder = (
    <B id="folder" onClick={() => choose("folder")}>
      <Folder />
      Add media folder
    </B>
  );
  const link = (text: string, icon: ReactNode = <ChevronRight />) => (
    <B id={text} key={text} onClick={() => open(text)}>
      {text}
      {icon}
    </B>
  );
  const results = (data: Item[], title: string) => (
    <Rail
      key={title + query}
      items={data}
      title={title}
      select={select}
      preview={preview}
      s={s}
    />
  );
  const appList = apps.map((x) => (
    <B key={x.id} id={x.id} onClick={() => toggle(x.id)}>
      {x.title}
      {s.favorites.includes(x.id) ? <Check /> : <Plus />}
    </B>
  ));
  const drop = (key: string, label: string) => (
    <B
      id={key}
      key={key}
      onClick={() => open("Remove", { id: key, title: label, kind: "Source" })}
    >
      {label}
      <em>Remove</em>
    </B>
  );
  const percent = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  function panel() {
    switch (name) {
      case "Keyboard":
        return (
          <Keyboard key={top!.entry!.name} entry={top!.entry!} settings={s} />
        );
      case "Welcome":
        return (
          <>
            <h2>Make it yours</h2>
            <p>
              Choose your display and favorites. You can change these anytime in
              Settings.
            </p>
            {pad}
            <B className="primary" id="start" onClick={back}>
              Start watching <ChevronRight />
            </B>
            {full}
            {theme}
            {connect}
            {link("Favorite apps")}
            <B id="skip" onClick={back}>
              Skip setup
            </B>
          </>
        );
      case "Quick settings":
        return (
          <>
            <p>
              {connected ? <Wifi /> : <WifiOff />}
              {connected
                ? "Network available"
                : "Offline · Local media available"}
            </p>
            {pad}
            {cycle("volume", "Player volume", percent, "%")}
            {theme}
            {full}
            <B id="sound" onClick={() => api.window("sound")}>
              Windows audio output
            </B>
            <B id="display" onClick={() => api.window("display")}>
              Display settings
            </B>
            {link("Settings", <Cog />)}
            <B id="min" onClick={() => api.window("min")}>
              Return to desktop
            </B>
            <B id="exit" onClick={() => api.window("close")}>
              <Power />
              Close CineOS
            </B>
          </>
        );
      case "Settings":
        return (
          <>
            {[
              "Appearance",
              "Home rows",
              "Favorite apps",
              "Controllers",
              "Playback",
              "Servers",
              "Google TV",
              "Sources & apps",
            ].map((x) => link(x))}
            {link("Quick settings", <SlidersHorizontal />)}
          </>
        );
      case "Appearance":
        return (
          <>
            {Object.entries(themeOptions).map(([key, values]) =>
              cycle(
                key as keyof Settings,
                key[0].toUpperCase() + key.slice(1),
                values,
              ),
            )}
            {cycle("background", "Backdrop", [
              "Media",
              "Orbit",
              "Violet",
              "Jade",
              "Ember",
              ...(catalog.images.includes("wallpaper") ? ["Wallpaper"] : []),
            ])}
            <B id="wall" onClick={() => choose("wallpaper")}>
              Choose wallpaper
            </B>
            {cycle("motion", "Animations", [true, false])}
            {cycle("low", "Low power", [false, true])}
            {cycle("cache", "Artwork cache", [0, 32, 96, 256], " MB")}
            <B
              id="import"
              onClick={async () => {
                const data = await api.theme(null);
                if (data !== undefined) update(validate(data));
              }}
            >
              Import theme
            </B>
            <B
              id="export"
              onClick={() => api.theme(JSON.stringify(validate(s), null, 2))}
            >
              Export theme
            </B>
          </>
        );
      case "Controllers":
        return (
          <>
            {pad}
            {cycle("dead", "Stick deadzone", [15, 20, 25, 30, 35, 40, 50], "%")}
            {cycle("rumble", "Vibration", percent, "%")}
            {cycle("layout", "Keyboard", ["QWERTY", "AZERTY"])}
            <B id="reset" onClick={() => update({ map: defaults.map })}>
              Reset mapping
            </B>
            {s.map.map(
              (v, j) =>
                v && (
                  <B key={j} id={"map" + j} onClick={() => bind(j)}>
                    {labels[j]}
                    <em>{j === remap ? "Press a button…" : v.toUpperCase()}</em>
                  </B>
                ),
            )}
          </>
        );
      case "Playback":
        return (
          <>
            {cycle("quality", "Jellyfin Mbps · 0 direct", [0, 2, 5, 10, 20])}
            {cycle("autoplay", "Next episode", [true, false])}
            {cycle("subtitle", "Subtitle size", [75, 100, 125, 150], "%")}
            {cycle("color", "Subtitle color", [
              "#ffffff",
              "#ffe593",
              "#9eeaff",
            ])}
            {cycle("sounds", "Interface sounds", [true, false])}
            {cycle("sound", "Interface volume", percent, "%")}
          </>
        );
      case "Home rows":
        return s.order.map((key, j) => {
          const move = (d: number) => {
            const a = [...s.order];
            a.splice(j, 1);
            a.splice((j + d + a.length + 1) % (a.length + 1), 0, key);
            update({ order: a });
          };
          return (
            <div key={key} className="line">
              <B
                id={key}
                onClick={() =>
                  update({
                    hidden: s.hidden.includes(key)
                      ? s.hidden.filter((x) => x !== key)
                      : [...s.hidden, key],
                  })
                }
              >
                {s.hidden.includes(key) ? <EyeOff /> : <Eye />}
                {key}
              </B>
              <B id={key + "up"} onClick={() => move(-1)}>
                <ArrowUp />
              </B>
              <B id={key + "down"} onClick={() => move(1)}>
                <ArrowDown />
              </B>
            </div>
          );
        });
      case "Favorite apps":
        return appList;
      case "Servers":
        return (
          <>
            {connect}
            <p>
              Use HTTPS. HTTP sends passwords and media without encryption.
              Reconnect to renew an expired session.
            </p>
            {catalog.servers.map((x) => drop(x.id, x.url))}
            <B id="sync" onClick={() => task(refresh)}>
              Refresh libraries
            </B>
          </>
        );
      case "Sources & apps":
        return (
          <>
            {addFolder}
            <B id="exe" onClick={() => choose("exe")}>
              Add Windows application
            </B>
            <B
              id="site"
              onClick={() =>
                type("Website name", (title) => {
                  if (title)
                    type(
                      "Website URL",
                      (url) =>
                        void task(async () => {
                          await api.site(title, url);
                          await refresh();
                        }),
                      "https://",
                    );
                })
              }
            >
              Add website
            </B>
            {catalog.folders.map((x) => drop(x, x))}
            {catalog.apps.map((x) => drop(x.id, x.title))}
          </>
        );
      case "Remove":
        return (
          <>
            <p>
              Disconnect {i?.title} from CineOS? Original files stay in place.
            </p>
            <B id="cancel" onClick={back}>
              Cancel
            </B>
            <B
              id="remove"
              onClick={async () => {
                await api.remove(i!.id);
                back();
                preview(feature);
                await refresh();
              }}
            >
              Remove
            </B>
          </>
        );
      case "Jellyfin": {
        const library = items.filter(remote);
        const continueRow = library
          .filter((x) => x.position && !x.watched)
          .sort((a, b) => (b.last || 0) - (a.last || 0));
        return (
          <>
            <h2>
              <img src="./jellyfin.svg" alt="" />
              Jellyfin
            </h2>
            {!catalog.servers.length ? (
              <>
                <p>
                  Connect a server to browse and play your library here with
                  your controller.
                </p>
                {connect}
              </>
            ) : (
              <>
                {!library.length && (
                  <p>
                    No titles loaded. Check your connection or refresh your
                    library.
                  </p>
                )}
                {results(continueRow, "Continue watching")}
                {results(
                  library.filter((x) => x.favorite),
                  "Favorites",
                )}
                {results(
                  library.filter((x) => x.kind === "Movie"),
                  "Movies",
                )}
                {results(
                  library.filter((x) => x.kind === "Series"),
                  "Series",
                )}
                {results(
                  library.filter((x) => x.kind === "BoxSet"),
                  "Collections",
                )}
                {results(
                  library.filter((x) => x.kind === "Episode"),
                  "Episodes",
                )}
                <div className="line">
                  <B id="reloadLibrary" onClick={() => task(refresh)}>
                    Refresh library
                  </B>
                  {link("Servers")}
                </div>
              </>
            )}
          </>
        );
      }
      case "App options":
        return (
          <>
            <p>{i!.title}</p>
            <B id="fav" onClick={() => toggle(i!.id)}>
              {s.favorites.includes(i!.id)
                ? "Remove from favorites"
                : "Add to favorites"}
            </B>
            {link("Sources & apps")}
          </>
        );
      case "Collection":
        return (
          <>
            <h2>{i!.title}</h2>
            {top?.children?.length ? (
              results(top.children.map(picked), "Browse")
            ) : (
              <p>This collection has no available items.</p>
            )}
          </>
        );
      case "Search": {
        const matches = all.filter((x) =>
          x.title.toLowerCase().includes(query.toLowerCase()),
        );
        return (
          <>
            <B id="query" onClick={enterSearch}>
              <Search />
              {query || "Search movies, shows and apps"}
            </B>
            <div className="line recent">
              {s.recent.map((x) => (
                <B key={x} id={x} onClick={() => search(x)}>
                  {x}
                </B>
              ))}
            </div>
            {query && !matches.length && (
              <p>No matches in your connected libraries.</p>
            )}
            {query
              ? ["Apps", "Local", "Jellyfin"].map((k, j) =>
                  results(
                    matches.filter(
                      (x) => (x.kind === "App" ? 0 : remote(x) ? 2 : 1) === j,
                    ),
                    k,
                  ),
                )
              : results(items.slice(0, 10), "Suggestions")}
          </>
        );
      }
      case "Details": {
        const x = picked(i!);
        const flag = (key: "favorite" | "watched") =>
          void task(async () => {
            const on = !x[key];
            if (remote(x)) await api.flag(x.id, key, on);
            patch(x.id, {
              [key]: on,
              ...(key === "watched" ? { position: 0 } : {}),
            });
          });
        return (
          <>
            <h2>{x.title}</h2>
            <p>
              {x.kind}　{x.year}　{x.duration ? clock(x.duration) : ""}
            </p>
            <p>{x.description}</p>
            <B
              id="watch"
              className="primary"
              onClick={() => (x.folder ? select(x) : open("Player", x))}
            >
              <Play />
              {x.folder
                ? "Browse"
                : x.position
                  ? "Resume · " + clock(x.position)
                  : "Play"}
            </B>
            <B id="favorite" onClick={() => flag("favorite")}>
              <Heart />
              {x.favorite ? "Remove favorite" : "Add favorite"}
            </B>
            <B id="watched" onClick={() => flag("watched")}>
              {x.watched ? "Mark unwatched" : "Mark watched"}
            </B>
            {!remote(x) && x.id !== "orbital" && (
              <>
                <B
                  id="rename"
                  onClick={() =>
                    type(
                      "Edit title",
                      (title) => {
                        if (title) patch(x.id, { title });
                      },
                      x.title,
                    )
                  }
                >
                  Edit title
                </B>
                <B
                  id="describe"
                  onClick={() =>
                    type(
                      "Description",
                      (description) => patch(x.id, { description }),
                      x.description,
                    )
                  }
                >
                  Edit description
                </B>
                <B id="art" onClick={() => choose("poster")}>
                  Choose poster
                </B>
              </>
            )}
          </>
        );
      }
    }
  }
  const [base, accent] = themes[s.theme];
  const prompt = (action: string) =>
    labels[s.map.indexOf(action)] || action.toUpperCase();
  const seen = useRef(false);
  useEffect(() => {
    if (!seen.current && items.length > 1) {
      seen.current = true;
      preview(
        items.find((x) => x.position && !x.watched && x.id !== feature.id) ||
          items[0],
      );
    }
  }, [items]);
  const background =
    s.background === "Media"
      ? h.back || h.art || "./0.jpg"
      : s.background === "Wallpaper"
        ? "cine://local/wallpaper?" + s.wall
        : "./" +
          ["Orbit", "Violet", "Jade", "Ember"].indexOf(s.background) +
          ".jpg";
  const style = {
    "--base": base,
    "--accent": s.accent === "Auto" ? accent : s.accent,
    "--shade": s.opacity / 100,
    "--blur": (s.low ? 0 : s.blur) + "px",
    "--speed": s.motion && !s.low ? 0.25 / s.speed + "s" : "0s",
    "--sub": s.subtitle * 0.021 + "vw",
    "--ink": s.color,
  } as CSSProperties;
  const player = stack.find((p) => p.name === "Player")?.item;
  const episodes = player?.series
    ? items
        .filter(
          (x) =>
            x.kind === "Episode" &&
            x.series === player.series &&
            x.id.split("_")[0] === player.id.split("_")[0],
        )
        .sort((a, b) =>
          a.title.localeCompare(b.title, undefined, { numeric: true }),
        )
    : [];
  const adjacent = (n: number) => {
    const x = episodes[episodes.findIndex((e) => e.id === player?.id) + n];
    return x
      ? () => {
          preview(x);
          pages((prev) =>
            prev.map((p) =>
              ["Player", "Details"].includes(p.name) ? { ...p, item: x } : p,
            ),
          );
        }
      : undefined;
  };
  const pull = () => {
    if (tab === 3) open("Sources & apps");
    else if (h.folder) select(h);
    else open("Player", h);
  };
  return (
    <main
      className={
        s.focus +
        " " +
        (s.theme === "Latte" ? "light" : "") +
        " " +
        (s.low ? "low" : "") +
        " " +
        (s.theme === "Liquid Glass" ? "glass" : "")
      }
      style={style}
      onKeyDown={(e) => {
        if (e.key === "Tab") e.preventDefault();
      }}
    >
      <img
        className="backdrop"
        key={background}
        src={background}
        onError={(e) => {
          e.currentTarget.onerror = null;
          if (!e.currentTarget.src.endsWith("/0.jpg")) {
            e.currentTarget.src = "./0.jpg";
            notify("Artwork unavailable · Showing Orbital");
          }
        }}
      />
      <div className="shade" />
      <div data-scope={!top ? "active" : ""} inert={!!top}>
        <header>
          <div className="brand">
            <img src="./mark.svg" />
            CineOS
          </div>
          <nav>
            <B id="search" aria-label="Search" onClick={startSearch}>
              <Search />
            </B>
            {tabs.map((x, j) => (
              <B
                id={"tab" + j}
                key={x}
                className={tab === j ? "current" : ""}
                onClick={() => moveTab(j)}
              >
                {x}
              </B>
            ))}
          </nav>
          <div className="system">
            <B
              id="settings"
              aria-label="Settings"
              onClick={() => open("Settings")}
            >
              <Cog />
            </B>
            {now.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })}
          </div>
        </header>
        <article key={tab + h.id}>
          <div className="eyebrow">
            {tab === 3
              ? "APPLICATIONS"
              : h.id === "orbital"
                ? "CINEOS ORIGINAL"
                : h.kind + "　" + (h.year || "")}
          </div>
          <h1 className={tab !== 3 && h.id === "orbital" ? "orbital" : ""}>
            {tab === 3 ? "Your apps" : h.title}
          </h1>
          <div className="meta">
            {tab === 3 ? (
              "Google TV emulator  ·  Jellyfin  ·  Streaming services"
            ) : (
              <>
                {h.kind}
                {!!h.duration && (
                  <>
                    <b /> {clock(h.duration)}
                  </>
                )}
                {h.id === "orbital" && (
                  <>
                    <b /> HD <b /> Silent
                  </>
                )}
              </>
            )}{" "}
          </div>
          <p>
            {tab === 3
              ? "Use the left stick to point, A to select and B to exit. Open Menu for playback help. Custom shortcuts open in Windows."
              : h.description || "Open details to explore this title."}
          </p>
          <div className="line">
            {tab === 3 && (
              <B
                id="tvHub"
                className="primary"
                onClick={() => open("Google TV")}
              >
                <Monitor />
                Google TV
              </B>
            )}
            <B id="hero" className={tab === 3 ? "" : "primary"} onClick={pull}>
              {tab === 3 ? <Plus /> : <Play fill="currentColor" />}
              {tab === 3
                ? "Add app"
                : h.folder
                  ? "Browse"
                  : h.position
                    ? "Resume"
                    : "Play now"}
            </B>
            <B
              id="more"
              onClick={() =>
                tab === 3 ? open("Favorite apps") : open("Details", h)
              }
            >
              {tab === 3 ? <Heart /> : <Info />}
              {tab === 3 ? "Favorites" : "More info"}
            </B>
          </div>
        </article>
        <div ref={home} className="shelves" key={tab}>
          {Object.entries(rows).map(([k, data]) => results(data, k))}
          {(!Object.values(rows).some((x) => x.length) || tab === 4) && (
            <section>
              <h3>
                {tab === 4 ? "Manage library" : "Bring your library to CineOS"}
              </h3>
              <div className="line">
                {addFolder}
                {connect}
                {link("Sources & apps")}
              </div>
            </section>
          )}
        </div>
      </div>
      {player && (
        <div
          data-scope={name === "Player" ? "active" : ""}
          inert={name !== "Player"}
        >
          <Player
            key={player.id}
            item={player}
            s={s}
            save={(p) => patch(player.id, p)}
            back={back}
            previous={adjacent(-1)}
            next={adjacent(1)}
            update={update}
            notice={notify}
          />
        </div>
      )}
      {name === "Service" && i && (
        <Service item={i} exit={back} control={control} />
      )}
      {name === "Google TV" && <GoogleTV settings={s} exit={back} control={control} />}
      {top &&
        name !== "Google TV" &&
        name !== "Player" &&
        name !== "Service" && (
          <div
            className={
              "overlay " +
              ([
                "Keyboard",
                "Welcome",
                "Collection",
                "Search",
                "Jellyfin",
              ].includes(name)
                ? "center"
                : "")
            }
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) back();
            }}
          >
            <div
              className={"panel " + name.replaceAll(" ", "")}
              key={name}
              data-scope="active"
            >
              {![
                "Keyboard",
                "Welcome",
                "Collection",
                "Details",
                "Jellyfin",
              ].includes(name) && <h2>{name}</h2>}
              {panel()}
              <B id="back" className="return" aria-label="Back" onClick={back}>
                <ArrowLeft />
              </B>
            </div>
          </div>
        )}
      {name !== "Google TV" && name !== "Player" && name !== "Service" && (
        <footer>
          <span>
            <kbd>{prompt("a")}</kbd>Select
          </span>
          <span>
            <kbd>{prompt("b")}</kbd>Back
          </span>
          <span>
            <kbd>{prompt("x")}</kbd>Search
          </span>
          <span>
            <kbd>{prompt("y")}</kbd>Quick settings
          </span>
          {!top && (
            <span>
              <Settings2 />
              {prompt("menu")} · Options
            </span>
          )}
        </footer>
      )}
      {(busy || toast) && <aside>{busy ? "Working…" : toast}</aside>}
      {splash && (
        <div className="splash">
          <div className="brand">
            <img src="./mark.svg" />
            CineOS
          </div>
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
