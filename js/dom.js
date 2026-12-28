// Small shared helpers for the views.
import { icon } from "./art.js";
export { icon };
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("potd." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("potd." + k, JSON.stringify(v)); } catch { /* ignore */ } },
};
export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
};

// ---- Dates: a day is a YYYY-MM-DD string; shown with its year ----
const at = (d) => new Date(d + "T12:00:00Z");
/** "Sunday, December 20, 2026" (page headers). */
export const fmtDate = (d) => at(d).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "Dec 20, 2026" (everywhere else). */
export const fmtShort = (d) => at(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "December 2026" (Archive headings). */
export const fmtMonth = (d) => at(d.slice(0, 7) + "-15").toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
/** "Feb 2025". */
export const fmtMonthShort = (d) => at(d.slice(0, 7) + "-15").toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" });
/** A moment (a Date, or an ISO time) as a day on this device's calendar, YYYY-MM-DD. A plain day passes through. */
export const localDay = (t = new Date()) => {
  if (typeof t === "string" && t.length <= 10) return t;
  const n = new Date(t);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
};
/** Today on this device's calendar, as YYYY-MM-DD. */
export const localToday = () => localDay();

export const authorLine = (p) => p.authors.length ? p.authors.slice(0, 6).join(", ") + (p.authorCount > 6 ? ` +${p.authorCount - 6} more` : "") : "";
export const getJSON = async (path) => { const r = await fetch(path, { cache: "no-cache" }); if (!r.ok) throw new Error(r.status); return r.json(); };
export const paperKey = (p) => (p.doi ?? p.url ?? p.title).toLowerCase();

// ---- Your own data, kept only in this browser (export and restore it in Settings → Data and backup) ----
// Papers are identified by their page in the app (#/day/<date>[/<n>] or #/watching/paper/<key>).

/** Saved papers: [{ url, title, venue, date, href, from?, savedAt, …snapshot for papers from Watching }]. */
export const savedList = () => store.get("saved", []);
export const isSaved = (url) => savedList().some((s) => s.url === url);
/** Saves or un-saves `entry` ({ url, title, venue, date, href }); returns whether it's saved now. */
export function toggleSaved(entry) {
  const list = savedList();
  const i = list.findIndex((s) => s.url === entry.url);
  if (i >= 0) list.splice(i, 1); else list.unshift({ ...entry, savedAt: localToday() });
  store.set("saved", list);
  return i < 0;
}

/**
 * Reading state of each paper you've opened: { href → { title, venue, date, state, opened, seen,
 * readAt?, pos? } }. `state` is "opened", "reading" (scrolled well in) or "read" (you said so);
 * `pos` is how far down the page you were (0–1). Papers opened before this existed count as opened.
 */
export function readingAll() {
  let all = store.get("reading", null);
  if (!all) {
    all = {};
    for (const href of Object.keys(store.get("read", {}))) all[href] = { state: "opened", opened: null };
    store.set("reading", all);
  }
  return all;
}
export const readingOf = (href) => readingAll()[href] ?? null;
/** Records that you opened a paper (keeps an earlier "reading" or "read"). */
export function markOpened(href, meta) {
  const all = readingAll(), now = new Date().toISOString();
  all[href] = { state: "opened", opened: localToday(), ...all[href], ...meta, seen: now };
  store.set("reading", all);
}
/** Updates one paper's reading state with `patch` (state, readAt, pos). */
export function setReading(href, patch) {
  const all = readingAll();
  all[href] = { state: "opened", opened: localToday(), ...all[href], ...patch };
  store.set("reading", all);
  return all[href];
}

/** Notes: { href → { title, venue, date, takeaway, highlights: [{ text, at }], updated } }. */
export const notesAll = () => store.get("notes", {});
export const notesOf = (href) => notesAll()[href] ?? null;
export function setNotes(href, meta, change) {
  const all = notesAll();
  const n = { takeaway: "", highlights: [], ...all[href], ...meta };
  change(n);
  n.updated = new Date().toISOString();
  if (!n.takeaway && !n.highlights.length) delete all[href]; else all[href] = n;
  store.set("notes", all);
  return all[href] ?? null;
}
/** Everything you wrote about a paper, as one string (for search). */
export const notesText = (n) => (n ? [n.takeaway, ...(n.highlights ?? []).map((x) => x.text)].join(" ") : "");

// ---- Screen readers: one small status region, page titles, focus on the new page ----
export function announce(msg) {
  const el = document.getElementById("status");
  if (!el) return;
  el.textContent = "";
  setTimeout(() => { el.textContent = msg; }, 50);
}

/** Copies text; true if it worked. Uses the Clipboard API, with the old selection trick as a fallback. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const ta = h("textarea", { class: "sr-only", readonly: true });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* not supported */ }
  ta.remove();
  return ok;
}

/** A short message in a pill above the tab bar (also read to screen readers). */
let toastTimer = 0;
export function toast(msg, ms = 4200) {
  let el = document.querySelector(".toast");
  if (!el) { el = h("div", { class: "toast", "aria-hidden": "true" }); document.body.append(el); }
  el.textContent = msg;
  el.classList.add("on");
  announce(msg);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), ms);
}

/** Saves `text` as a file (BibTeX, RIS, a backup). */
export function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** A row of "Loading…" while a page fetches its data. */
export const loading = (what = "Loading…") => h("p", { class: "loading", role: "status" }, h("span", { class: "spinner", "aria-hidden": "true" }), what);

// ---- Back: return to where you came from inside the app, or else to the page's parent ----
// Each history entry we create is numbered; entry 0 is wherever the app was opened. The scroll
// position of each entry is remembered (this tab only), so Back returns to the same spot.
let depth = 0, started = false, replacing = false, revisit = false, paused = true;
const SCROLL = "potd.scroll";
const scrolls = () => { try { return JSON.parse(sessionStorage.getItem(SCROLL)) ?? {}; } catch { return {}; } };
let saveFrame = 0;
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
addEventListener("scroll", () => {
  if (paused) return;                      // a page is being drawn or restored
  const d = depth, y = Math.round(scrollY);
  cancelAnimationFrame(saveFrame);
  saveFrame = requestAnimationFrame(() => {
    if (paused || d !== depth) return;
    const all = scrolls();
    all[d] = y;
    try { sessionStorage.setItem(SCROLL, JSON.stringify(all)); } catch { /* full or private */ }
  });
}, { passive: true });
/** Call on every route change. */
export function trackHistory() {
  paused = true;
  cancelAnimationFrame(saveFrame);
  const d = history.state?.d;
  revisit = typeof d === "number" && started;
  if (typeof d === "number") depth = d;
  else {
    depth = !started || replacing ? depth : depth + 1;
    history.replaceState({ d: depth }, "");
    const all = scrolls();
    delete all[depth];                     // a new page at this depth starts at the top
    try { sessionStorage.setItem(SCROLL, JSON.stringify(all)); } catch { /* ignore */ }
  }
  started = true; replacing = false;
}
/** Whether this page was reached with Back or Forward (so its old scroll position applies). */
export const isRevisit = () => revisit;
/**
 * After a page has drawn: back at its old scroll position if you returned to it, else at the top.
 * Pages that keep growing (images, cards filled in later) get a few more tries.
 */
export function restoreScroll() {
  const y = revisit ? scrolls()[depth] ?? 0 : 0;
  const at = depth;
  scrollTo(0, y);
  if (!y) { paused = false; return; }
  let tries = 0;
  const again = () => {
    if (at !== depth) return;
    if (Math.abs(scrollY - y) < 4 || ++tries > 12) { paused = false; return; }
    scrollTo(0, y);
    setTimeout(again, 120);
  };
  setTimeout(again, 120);
}
/** Go back one page in the app; if there's nothing to go back to (opened here directly), go to `parent`. */
export function goBack(parent) {
  if (depth > 0) history.back();
  else { replacing = true; location.replace(parent); }
}

const SYNC_TEXT = { synced: "Synced to GitHub", saving: "Saving…", local: "Saved on this device only" };
/** The settings button: a gear, with a ⚠ when saving to GitHub failed or a dot for the sync state. */
export function gearLink(status) {
  const err = status?.state === "error";
  const label = status ? (err ? `Settings. Not saved to GitHub: ${status.message}` : `Settings. ${SYNC_TEXT[status.state] ?? ""}`) : "Settings";
  return h("a", { class: "gear" + (err ? " error" : ""), href: "#/settings", "aria-label": label, title: label },
    err ? icon("warn", "warn-mark") : status ? h("span", { class: `sync ${status.state}`, "aria-hidden": "true" }) : null,
    icon("gear"));
}
/** The Back button of a page below the top level (see goBack). */
export const backButton = (href) => h("button", { class: "back-btn", onclick: () => goBack(href) }, icon("back"), "Back");
/**
 * Page header: a large title with the settings button beside it, and the date underneath. `back`
 * ({ href }) puts a Back button above the title, for pages below the top level: it returns to the
 * previous page, or to `href` (the parent) if the app was opened on this page.
 */
export function masthead(title, sub, status, back = null) {
  return h("header", { class: "masthead" + (back ? " sub" : "") },
    back ? backButton(back.href) : null,
    h("h1", { tabindex: "-1" }, title),
    gearLink(status),
    sub ? h("p", { class: "date" }, sub) : null);
}

/** The words of a Save button, with its star. */
export const saveLabel = (on) => [icon(on ? "starOn" : "star"), on ? "Saved" : "Save"];

/** Children for append/replaceChildren: flattens nested arrays and drops null/false (which would print as "null"). */
export const kids = (...xs) => xs.flat(3).filter((x) => x != null && x !== false);
