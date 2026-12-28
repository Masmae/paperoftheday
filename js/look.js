// Pure helpers for the look of the app (no DOM), shared by the views and the tests (npm test).

/**
 * Each weekday has its own cover ink. `cover` is the cover field (white text on it, except Thursday's
 * saffron, which takes ink text); `light`/`dark` are the same hue tuned for text on the page ground.
 */
export const INKS = [
  { name: "lagoon", cover: "#1F6F94", light: "#1F6F94", dark: "#7FC4E8" },     // Sunday
  { name: "pine", cover: "#165E52", light: "#165E52", dark: "#5FC4B0" },
  { name: "mulberry", cover: "#74294B", light: "#74294B", dark: "#E89BBE" },
  { name: "cobalt", cover: "#2343B5", light: "#2343B5", dark: "#9DAEFF" },
  { name: "saffron", cover: "#E2A72E", light: "#8A5F00", dark: "#E2A72E", inkText: true },
  { name: "graphite", cover: "#232429", light: "#232429", dark: "#C9CBD1" },
  { name: "moss", cover: "#4F7A2B", light: "#436826", dark: "#9CCB6E" },
];

/** The ink of a day (YYYY-MM-DD), by its weekday. */
export const dayInk = (date) => INKS[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** Issue numbers: the first day with a paper is No. 1, the next No. 2, and so on. Returns a Map date → number. */
export function issueNumbers(dates) {
  const sorted = [...new Set(dates)].sort();
  return new Map(sorted.map((d, i) => [d, i + 1]));
}

/** A small seeded random generator (same seed, same drawing). */
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
/** A number from a string, to seed drawings by a date or an id. */
export function seedOf(text) {
  let x = 2166136261;
  for (const c of String(text)) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  return x >>> 0;
}

const VIRIDIS = ["#440154", "#482878", "#3E4A89", "#31688E", "#26828E", "#1F9E89", "#35B779", "#6DCD59", "#B4DE2C", "#FDE725"];
/** The viridis colormap at t in [0, 1], as #rrggbb. */
export function viridis(t) {
  const x = Math.min(1, Math.max(0, t)) * (VIRIDIS.length - 1), i = Math.min(VIRIDIS.length - 2, Math.floor(x)), f = x - i;
  const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const a = p(VIRIDIS[i]), b = p(VIRIDIS[i + 1]);
  return "#" + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, "0")).join("");
}

