// Diagrams for lessons: a few hand-made templates filled with validated data (js/schema.js), never
// generated pictures. flow (tappable steps), bars, table, and real-data plots drawn from
// data/datasets/*.json by key (mean–variance with a toggle, zeros, library sizes, a noise ceiling).
// Every diagram has a caption, a text alternative and, for numbers, a data table.
import { h, getJSON, icon } from "./dom.js";
import { mathText as m } from "./math.js";

const NS = "http://www.w3.org/2000/svg";
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
};
const fmt = (x) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString() : Math.abs(x) >= 10 ? String(Math.round(x * 10) / 10) : String(Number(x.toPrecision(3))));

const datasets = new Map();
const dataset = (id) => { if (!datasets.has(id)) datasets.set(id, getJSON(`data/datasets/${id}.json`).catch((e) => { datasets.delete(id); throw e; })); return datasets.get(id); };

/** A data table (also the accessible alternative of a chart). */
function table(columns, rows, caption = null) {
  return h("div", { class: "dtable-wrap" }, h("table", { class: "dtable" },
    caption ? h("caption", { class: "sr-only" }, caption) : null,
    h("thead", {}, h("tr", {}, columns.map((c) => h("th", { scope: "col" }, m(String(c)))))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((x, i) => (i === 0 ? h("th", { scope: "row" }, m(String(x))) : h("td", { class: typeof x === "number" ? "num" : null }, typeof x === "number" ? fmt(x) : m(String(x))))))))));
}
const dataFold = (columns, rows) => h("details", { class: "data-fold" }, h("summary", {}, "Data table"), table(columns, rows));

/** A flow of tappable steps: the detail of a step shows under it. */
function flow(d) {
  const box = h("ol", { class: "flow" });
  d.steps.forEach((st, i) => {
    const detail = h("p", { class: "flow-detail", id: `fd-${Math.random().toString(36).slice(2, 8)}`, hidden: true }, m(st.detail));
    const btn = h("button", { class: "flow-step", "aria-expanded": "false", "aria-controls": detail.id, onclick: () => {
      const open = btn.getAttribute("aria-expanded") !== "true";
      btn.setAttribute("aria-expanded", String(open));
      detail.hidden = !open;
    } }, h("span", { class: "flow-n", "aria-hidden": "true" }, String(i + 1)), h("span", { class: "flow-label" }, m(st.label)), icon("down", "flow-chev"));
    box.append(h("li", {}, btn, detail));
  });
  return [h("p", { class: "note tap-hint" }, "Tap a step to see why."), box];
}

/** Grouped bars with value labels. */
function bars(d) {
  const n = d.categories.length, k = d.series.length;
  const W = 320, rowH = 18 * k + 14, H = n * rowH + 8, left = 104;
  const max = Math.max(...d.series.flatMap((x) => x.values.map(Math.abs)), 1e-9);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-hidden": "true" });
  d.categories.forEach((c, i) => {
    const y0 = 4 + i * rowH;
    svg.append(s("text", { x: left - 8, y: y0 + rowH / 2, class: "lab", "text-anchor": "end", "dominant-baseline": "middle" }, c.length > 16 ? c.slice(0, 15) + "…" : c));
    d.series.forEach((ser, j) => {
      const v = ser.values[i], w = Math.max(1, (Math.abs(v) / max) * (W - left - 46));
      const y = y0 + 4 + j * 18;
      svg.append(s("rect", { x: left, y, width: w, height: 14, rx: 2, class: `bar s${j}` }), s("text", { x: left + w + 4, y: y + 7, class: "val", "dominant-baseline": "middle" }, fmt(v)));
    });
  });
  const legend = k > 1 ? h("div", { class: "legend" }, d.series.map((ser, j) => h("span", {}, h("i", { class: `key s${j}` }), ser.label))) : null;
  return [legend, svg, dataFold(["", ...d.series.map((x) => x.label + (d.unit ? ` (${d.unit})` : ""))], d.categories.map((c, i) => [c, ...d.series.map((x) => x.values[i])]))];
}

/** Axes for a scatter or line plot; log scales take log10 of positive values. */
function plot({ xs, ys, xlog, ylog, xlabel, ylabel, diag = false, line = null, connect = false, xr = null, yr = null }) {
  const W = 320, H = 220, L = 44, R = 10, T = 10, B = 36;
  const tx = (v) => (xlog ? Math.log10(v) : v), ty = (v) => (ylog ? Math.log10(v) : v);
  const pts = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => (!xlog || x > 0) && (!ylog || y > 0) && Number.isFinite(x) && Number.isFinite(y));
  const X = pts.map(([x]) => tx(x)), Y = pts.map(([, y]) => ty(y));
  const [x0, x1] = xr ?? [Math.min(...X), Math.max(...X)], [y0, y1] = yr ?? [Math.min(...Y), Math.max(...Y)];
  const sx = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R), sy = (v) => H - B - ((v - y0) / (y1 - y0 || 1)) * (H - T - B);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart plot", role: "img", "aria-hidden": "true" });
  svg.append(s("line", { x1: L, y1: H - B, x2: W - R, y2: H - B, class: "axis" }), s("line", { x1: L, y1: T, x2: L, y2: H - B, class: "axis" }));
  const ticks = (a, b, log) => {
    if (log) { const out = []; for (let e = Math.ceil(a); e <= Math.floor(b); e++) out.push(e); return out.length > 6 ? out.filter((_, i) => i % 2 === 0) : out; }
    const step = niceStep((b - a) / 4); const out = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Number(v.toPrecision(6))); return out;
  };
  const tl = (v, log) => (log ? (v === 0 ? "1" : `10${sup(v)}`) : fmt(v));
  for (const v of ticks(x0, x1, xlog)) svg.append(s("text", { x: sx(v), y: H - B + 14, class: "tick", "text-anchor": "middle" }, tl(v, xlog)));
  for (const v of ticks(y0, y1, ylog)) svg.append(s("text", { x: L - 5, y: sy(v), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, tl(v, ylog)));
  svg.append(s("text", { x: (L + W - R) / 2, y: H - 4, class: "lab", "text-anchor": "middle" }, xlabel), s("text", { x: 11, y: (T + H - B) / 2, class: "lab", "text-anchor": "middle", transform: `rotate(-90 11 ${(T + H - B) / 2})` }, ylabel));
  if (diag) { const a = Math.max(x0, y0), b = Math.min(x1, y1); svg.append(s("line", { x1: sx(a), y1: sy(a), x2: sx(b), y2: sy(b), class: "ref" })); }
  if (line) svg.append(s("line", { x1: sx(line[0][0]), y1: sy(line[0][1]), x2: sx(line[1][0]), y2: sy(line[1][1]), class: "ref" }));
  if (connect) svg.append(s("polyline", { points: X.map((x, i) => `${sx(x)},${sy(Y[i])}`).join(" "), class: "trace" }));
  const g = s("g", { class: "pts" });
  X.forEach((x, i) => g.append(s("circle", { cx: sx(x), cy: sy(Y[i]), r: connect ? 3.2 : 2.1 })));
  svg.append(g);
  return svg;
}
const niceStep = (r) => { const p = 10 ** Math.floor(Math.log10(r || 1)); const f = r / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; };
const SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
const sup = (n) => String(n).split("").map((c) => SUP[c] ?? c).join("");

/** Real-data plots by dataset key, with a provenance line. */
async function realData(d, box) {
  let file;
  try { file = await dataset(d.dataset); } catch { box.replaceChildren(h("p", { class: "note" }, "The data for this figure couldn't load (offline?).")); return; }
  const prov = h("p", { class: "provenance-line" }, h("b", {}, file.provenance.source === "simulated" ? "Simulated data. " : "Real data. "),
    file.provenance.source === "simulated" ? `${file.title}; seed ${file.provenance.seed}; ${file.provenance.note}` : file.provenance.source,
    " Computed by ", h("code", {}, file.provenance.script), file.provenance.generated ? ` on ${file.provenance.generated.slice(0, 10)}.` : ".");
  if (d.key === "meanvar") {
    const mv = file.meanvar, views = Object.entries(mv.views);
    let cur = views[0][0];
    const area = h("div", {});
    const seg = h("div", { class: "segmented wide small", role: "group", "aria-label": "Representation" });
    const draw = () => {
      const v = mv.views[cur];
      seg.replaceChildren(...views.map(([k, x]) => h("button", { class: "seg", "aria-pressed": String(k === cur), onclick: () => { cur = k; draw(); } }, k === "raw" ? "Raw" : k === "cp10k" ? "CP10k" : "log1p")));
      const lo = Math.min(...v.mean.filter((x) => x > 0)), hi = Math.max(...v.mean);
      area.replaceChildren(plot({ xs: v.mean, ys: v.var, xlog: true, ylog: true, xlabel: `mean (${v.label})`, ylabel: "variance", line: cur === "raw" ? [[Math.log10(lo), Math.log10(lo)], [Math.log10(hi), Math.log10(hi)]] : null }),
        h("p", { class: "note" }, `${v.label}: slope of log variance on log mean ≈ ${mv.slopes[cur]}${cur === "raw" ? ". The line is variance = mean (Poisson)." : "."} ${mv.genes.length} genes.`));
    };
    draw();
    box.replaceChildren(h("p", { class: "note tap-hint" }, "Predict how the cloud will change, then switch."), seg, area, prov);
  } else if (d.key === "zeros") {
    const z = file.zeros;
    box.replaceChildren(plot({ xs: z.poissonExpected, ys: z.observed, xlabel: "zero fraction expected from sampling", ylabel: "observed zero fraction", diag: true, xr: [0, 1], yr: [0, 1] }),
      h("p", { class: "note" }, `${z.genes.length} genes in ${z.cells} ${z.population}. The diagonal is "zeros explained by sampling alone".`),
      dataFold(["Marker (own type)", "mean UMI", "observed zeros", "expected"], z.markersInOwnType.map((r) => [`${r.gene} in ${r.type}`, r.meanUMI, r.observedZero, r.poissonExpectedZero])), prov);
  } else if (d.key === "libsize") {
    const l = file.libsize;
    const top = l.counts.reduce((a, b, i) => (b > 0 ? i : a), 0);
    const cats = l.counts.slice(0, top + 1).map((_, i) => `${l.edges[i]}–${l.edges[i + 1]}`);
    const W = 320, H = 150, L = 8, B = 30, bw = (W - 2 * L) / cats.length, max = Math.max(...l.counts);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-hidden": "true" });
    l.counts.slice(0, top + 1).forEach((c, i) => svg.append(s("rect", { x: L + i * bw + 0.5, y: H - B - (c / max) * (H - B - 8), width: bw - 1, height: (c / max) * (H - B - 8), class: "bar s0" })));
    svg.append(s("line", { x1: L, y1: H - B, x2: W - L, y2: H - B, class: "axis" }),
      s("text", { x: L, y: H - B + 14, class: "tick" }, String(l.edges[0])), s("text", { x: W - L, y: H - B + 14, class: "tick", "text-anchor": "end" }, String(l.edges[top + 1])),
      s("text", { x: W / 2, y: H - 4, class: "lab", "text-anchor": "middle" }, "total UMIs per cell"));
    box.replaceChildren(svg, h("p", { class: "note" }, `${l.n.toLocaleString()} cells. Median ${l.median.toLocaleString()} UMIs; 10th–90th percentile ${l.q10.toLocaleString()}–${l.q90.toLocaleString()} (a ${l.foldRange90}-fold range).`),
      dataFold(["Cell type", "cells", "median UMIs"], l.byType.map((r) => [r.type, r.cells, r.median])), prov);
  } else if (d.key === "noiseCeiling") {
    const nc = file.noiseCeiling;
    box.replaceChildren(plot({ xs: nc.byMean.map((r) => r.meanCount), ys: nc.byMean.map((r) => r.spearman), xlog: true, xlabel: "mean count per location", ylabel: "best possible Spearman", connect: true, yr: [0, 1] }),
      h("p", { class: "note" }, "A perfect predictor of the true rate, scored against Poisson counts."),
      dataFold(["mean count", "zeros", "Spearman", "Pearson"], nc.byMean.map((r) => [r.meanCount, r.zeroFraction, r.spearman, r.pearson])), prov);
  }
}

/** A diagram block: { template, data, caption, alt }. */
export function diagram(b) {
  const body = h("div", { class: "diagram-body" });
  const d = b.data ?? {};
  if (b.template === "flow") body.append(...flow(d));
  else if (b.template === "bars") body.append(...bars(d).filter(Boolean));
  else if (b.template === "table") body.append(table(d.columns, d.rows, b.caption));
  else { body.append(h("p", { class: "loading" }, h("span", { class: "spinner", "aria-hidden": "true" }), "Loading data…")); realData(d, body); }
  const label = b.template === "table" && d.illustrative && !/illustrative/i.test(b.caption ?? "") ? "Illustrative numbers" : b.template === "table" && d.source ? `Data: ${d.source}` : null;
  return h("figure", { class: `diagram ${b.template}`, role: "group", "aria-label": b.alt },
    body, h("figcaption", {}, m(b.caption), label ? h("span", { class: "tag" }, label) : null));
}

export { table as dataTable };
