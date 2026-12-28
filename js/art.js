// Drawn things: the icon set, the stained-slide specimens on Learn, and the candidates strip plot.
// Everything is generated SVG from numbers only (no outside markup).
import { rng, viridis } from "./look.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (viewBox, body, cls = "") => {
  const el = document.createElementNS(NS, "svg");
  el.setAttribute("viewBox", viewBox);
  el.setAttribute("aria-hidden", "true");
  el.setAttribute("focusable", "false");
  if (cls) el.setAttribute("class", cls);
  el.innerHTML = body;
  return el;
};

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  gear: `<g ${STROKE}><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g>`,
  back: `<path ${STROKE} stroke-width="2.2" d="M15 5l-7 7 7 7"/>`,
  next: `<path ${STROKE} stroke-width="2.2" d="M9 5l7 7-7 7"/>`,
  star: `<path ${STROKE} d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2 6.6 20.1l1-6.1-4.4-4.3 6.1-.9z"/>`,
  starOn: `<path fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2 6.6 20.1l1-6.1-4.4-4.3 6.1-.9z"/>`,
  out: `<path ${STROKE} stroke-width="2" d="M8 16L16.5 7.5M9 7h8v8"/>`,
  play: `<path fill="currentColor" d="M7 4.5v15l12.5-7.5z"/>`,
  stop: `<rect fill="currentColor" x="6" y="6" width="12" height="12" rx="2"/>`,
  check: `<path ${STROKE} stroke-width="2.4" d="M5 12.5l4.5 4.5L19 7.5"/>`,
  cross: `<path ${STROKE} stroke-width="2.4" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`,
  down: `<path ${STROKE} stroke-width="2.2" d="M12 4.5v15M5.5 13l6.5 6.5 6.5-6.5"/>`,
  warn: `<g ${STROKE}><path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5"/></g><circle fill="currentColor" cx="12" cy="17.3" r="1.1"/>`,
  plus: `<path ${STROKE} stroke-width="2.2" d="M12 5v14M5 12h14"/>`,
  pause: `<g fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></g>`,
  rewind: `<path ${STROKE} stroke-width="2" d="M11 7l-5 5 5 5M18 7l-5 5 5 5"/>`,
  forward: `<path ${STROKE} stroke-width="2" d="M6 7l5 5-5 5M13 7l5 5-5 5"/>`,
  headphones: `<g ${STROKE}><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3.5" y="14" width="4.5" height="6.5" rx="1.6"/><rect x="16" y="14" width="4.5" height="6.5" rx="1.6"/></g>`,
  bulb: `<g ${STROKE}><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/></g>`,
};
/** An icon from the set, sized by CSS (1em by default). */
export const icon = (name, cls = "") => svg("0 0 24 24", ICONS[name], `icon ${cls}`.trim());

/**
 * A stained specimen for a slide: "he" is H&E (eosin pink, hematoxylin nuclei, glands with an empty
 * lumen), "hema" is hematoxylin only (pale blue, blue nuclei). Decorative and drawn from `seed`.
 */
export function specimen(seed, kind = "he", w = 260, h = 112) {
  const r = rng(seed), f = (x) => x.toFixed(1);
  const he = kind === "he";
  const c = he
    ? { ground: "#F3C9D8", fiber: ["#E08CAF", "#EBA9C2"], ring: "#D987AE", lumen: "#FCF1F6", nuc: ["#3A2C7A", "#4A3990"], stroma: "#33276C", rbc: "#D2366E" }
    : { ground: "#D9E3F2", fiber: ["#B9C9E4", "#C8D5EA"], ring: "#AFC0E0", lumen: "#F3F6FB", nuc: ["#2B3C86", "#3A4C9A"], stroma: "#26357A", rbc: null };
  const out = [`<rect width="${w}" height="${h}" fill="${c.ground}"/>`];
  for (let i = 0; i < 70; i++) {
    const x = r() * w, y = r() * h, len = 30 + r() * 70, a = (r() - 0.5) * 0.9;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len, cx = (x + x2) / 2 + (r() - 0.5) * 30, cy = (y + y2) / 2 + (r() - 0.5) * 30;
    out.push(`<path d="M${f(x)} ${f(y)}Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)}" stroke="${c.fiber[i % 2]}" stroke-width="${f(0.6 + r() * 1.6)}" fill="none" opacity="${(0.4 + r() * 0.5).toFixed(2)}"/>`);
  }
  const glands = Math.max(3, Math.round(w / 75));
  for (let g = 0; g < glands; g++) {
    const gx = r() * w, gy = r() * h, gr = 11 + r() * 13;
    out.push(`<ellipse cx="${f(gx)}" cy="${f(gy)}" rx="${f(gr * 1.9)}" ry="${f(gr * 1.5)}" fill="${c.ring}" opacity=".7"/>`,
      `<ellipse cx="${f(gx)}" cy="${f(gy)}" rx="${f(gr * 1.05)}" ry="${f(gr * 0.75)}" fill="${c.lumen}"/>`);
    const n = Math.round(gr * 1.6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.2, x = gx + Math.cos(a) * gr * 1.45, y = gy + Math.sin(a) * gr * 1.12;
      out.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(2.5 + r())}" ry="${f(1.5 + r() * 0.5)}" transform="rotate(${(a * 57.3).toFixed(0)} ${f(x)} ${f(y)})" fill="${c.nuc[k % 2]}"/>`);
    }
  }
  for (let i = 0; i < 60; i++) {
    const x = r() * w, y = r() * h;
    out.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(1.8 + r() * 2)}" ry="${f(0.8 + r() * 0.6)}" transform="rotate(${((r() - 0.5) * 60).toFixed(0)} ${f(x)} ${f(y)})" fill="${c.stroma}" opacity="${(0.6 + r() * 0.35).toFixed(2)}"/>`);
  }
  if (c.rbc) for (let i = 0; i < 6; i++) out.push(`<circle cx="${f(r() * w)}" cy="${f(r() * h)}" r="${f(2.2 + r() * 0.8)}" fill="${c.rbc}" opacity=".8"/>`);
  const el = svg(`0 0 ${w} ${h}`, out.join(""), "specimen");
  el.setAttribute("preserveAspectRatio", "xMidYMid slice");
  return el;
}

/**
 * The day's candidates as a strip plot: one dot per candidate, x is rank (the pick on the right),
 * y is jitter, colour is viridis by rank. The pick is the ringed dot.
 */
export function stripPlot(n, seed, w = 300, h = 40) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n - 1; i++) {
    const x = 4 + (i / Math.max(1, n - 1)) * (w - 16), y = 5 + r() * (h - 10);
    out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6" fill="${viridis(i / Math.max(1, n - 1))}"/>`);
  }
  out.push(`<circle cx="${w - 7}" cy="${h / 2}" r="5" fill="${viridis(1)}" stroke="currentColor" stroke-width="1.8"/>`);
  return svg(`0 0 ${w} ${h}`, out.join(""), "strip");
}
