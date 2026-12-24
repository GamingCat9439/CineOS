export type TVState = {
  sdk: string;
  devices: { name: string; type: string }[];
  selected: string;
  ready: boolean;
  starting: boolean;
  apps: string[];
  fault: string;
};
export type Item = {
  id: string;
  title: string;
  kind: string;
  description?: string;
  year?: string;
  created?: number;
  art?: string;
  back?: string;
  src?: string;
  sub?: string;
  folder?: boolean;
  series?: string;
  position?: number;
  duration?: number;
  watched?: boolean;
  favorite?: boolean;
  last?: number;
};
type Short = { id: string; title: string };
export type Catalog = {
  folders: string[];
  apps: Short[];
  servers: { id: string; url: string }[];
  images: string[];
};
export type Stream = {
  src: string;
  audio: { label: string; index: number }[];
  subs: { label: string; src: string }[];
  session?: string;
  source?: string;
};
declare global {
  interface Window {
    cine: {
      state(): Promise<Catalog>;
      scan(): Promise<{ items: Item[]; errors: string[] }>;
      changed(fn: () => void): () => void;
      choose(what: string): Promise<string | undefined>;
      remove(id: string): Promise<void>;
      site(title: string, url: string): Promise<void>;
      tv(key: "volume", value: string): Promise<string>;
      tv(key: string, value?: string): Promise<TVState | void>;
      launch(id: string): Promise<void>;
      service(
        action: string,
        id?: string,
        dx?: number,
        dy?: number,
      ): Promise<void>;
      status(
        fn: (id: string, event: string, detail: string) => void,
      ): () => void;
      fallback(id: string): Promise<void>;
      connect(url: string, user: string, password: string): Promise<void>;
      list(key: string): Promise<Item[]>;
      info(key: string, q: number, a: number): Promise<Stream>;
      flag(key: string, type: string, on: boolean): Promise<void>;
      report(
        key: string,
        event: string,
        seconds: number,
        session: string,
        source: string,
        paused: boolean,
      ): Promise<void>;
      window(action: string): Promise<void>;
      paste(): Promise<string>;
      theme(data: string | null): Promise<unknown>;
      cache(n: number): Promise<void>;
    };
  }
}
export const services: Record<string, string[]> = {
  netflix: ["Netflix", "#050505"],
  primevideo: ["Prime Video", "#1065ae"],
  disney: ["Disney+", "#043d48"],
  youtube: ["YouTube", "#f6f7fa"],
  crunchyroll: ["Crunchyroll", "#ff640a"],
  spotify: ["Spotify", "#101713"],
  appletv: ["Apple TV", "#16171a"],
  max: ["HBO Max", "#101014"],
  twitch: ["Twitch", "#6731c8"],
  plex: ["Plex", "#262729"],
  jellyfin: ["Jellyfin", "#242040"],
};
export const feature: Item = {
  id: "orbital",
  title: "Orbital",
  kind: "Ambient film",
  description:
    "Drift above the rings of a distant world as the first light of dawn breaks across the horizon.",
  duration: 30,
  src: "./orbital.webm",
  back: "./0.jpg",
  art: "./0.jpg",
};
export const themes: Record<string, string[]> = {
  CineOS: ["#070e18", "#79f5dd"],
  "Google TV": ["#121921", "#aed4fb"],
  "Apple TV": ["#141416", "#eeeeff"],
  Mocha: ["#1e1e2e", "#cba6f7"],
  Macchiato: ["#24273a", "#f5bde6"],
  Frappé: ["#303446", "#8caaee"],
  Latte: ["#eff1f5", "#8839ef"],
  "OLED Black": ["#000000", "#ffffff"],
  "Liquid Glass": ["#0d1e2d", "#9be9ff"],
};
export const sections = [
  "Continue watching",
  "Favorite apps",
  "Recently added",
  "Recommended movies",
  "Recommended shows",
  "Local media",
  "Recently played",
  "Favorites",
  "Included with CineOS",
];
export const defaults = {
  theme: "CineOS",
  accent: "Auto",
  opacity: 35,
  blur: 28,
  speed: 1,
  size: 12,
  focus: "Outline",
  motion: true,
  low: false,
  sounds: true,
  sound: 20,
  volume: 80,
  dead: 30,
  rumble: 20,
  layout: "QWERTY",
  autoplay: true,
  quality: 0,
  subtitle: 100,
  color: "#ffffff",
  cache: 96,
  background: "Media",
  wall: 0,
  order: sections,
  hidden: [] as string[],
  favorites: Object.keys(services),
  recent: [] as string[],
  map: [
    "a",
    "b",
    "x",
    "y",
    "lb",
    "rb",
    "lt",
    "rt",
    "home",
    "menu",
    "",
    "",
    "up",
    "down",
    "left",
    "right",
  ],
  ready: false,
};
export type Settings = typeof defaults;
export const themeOptions = {
  theme: Object.keys(themes),
  accent: ["Auto", "#79f5dd", "#ffbd88", "#f5bde6", "#89b4fa", "#ffffff"],
  opacity: [15, 25, 35, 50, 65, 80],
  blur: [0, 12, 28, 44, 60],
  speed: [0.5, 1, 1.5, 2],
  size: [10, 12, 15, 18],
  focus: ["Outline", "Lift", "Underline"],
};
export function validate(data: unknown) {
  if (!data || typeof data !== "object")
    throw Error("Choose a CineOS theme file.");
  for (const [key, options] of Object.entries(themeOptions))
    if (!(options as unknown[]).includes(Reflect.get(data, key)))
      throw Error("Invalid theme field · " + key);
  return Object.fromEntries(
    Object.keys(themeOptions).map((key) => [key, Reflect.get(data, key)]),
  ) as Partial<Settings>;
}
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export const remote = (i: Item) => i.id.includes("_");
export const clock = (n: number) =>
  [Math.floor(n / 3600), Math.floor(n / 60) % 60, Math.floor(n % 60)]
    .slice(n >= 3600 ? 0 : 1)
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
