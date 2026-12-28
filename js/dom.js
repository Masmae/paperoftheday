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
/** Today on this device's calendar, as YYYY-MM-DD. */
export const localToday = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };

export const authorLine = (p) => p.authors.length ? p.authors.slice(0, 6).join(", ") + (p.authorCount > 6 ? ` +${p.authorCount - 6} more` : "") : "";
export const getJSON = async (path) => { const r = await fetch(path, { cache: "no-cache" }); if (!r.ok) throw new Error(r.status); return r.json(); };
export const paperKey = (p) => (p.doi ?? p.url ?? p.title).toLowerCase();

// ---- Saved papers (this browser only) and which papers you've opened ----
export const savedList = () => store.get("saved", []);
export const isSaved = (url) => savedList().some((s) => s.url === url);
/** Saves or un-saves `entry` ({ url, title, venue, date, href? }); returns whether it's saved now. */
export function toggleSaved(entry) {
  const list = savedList();
  const i = list.findIndex((s) => s.url === entry.url);
  if (i >= 0) list.splice(i, 1); else list.unshift({ ...entry, savedAt: localToday() });
  store.set("saved", list);
  return i < 0;
}
export function markRead(href) { const r = store.get("read", {}); if (!r[href]) { r[href] = 1; store.set("read", r); } }
export const readSet = () => store.get("read", {});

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

/** A row of "Loading…" while a page fetches its data. */
export const loading = (what = "Loading…") => h("p", { class: "loading", role: "status" }, h("span", { class: "spinner", "aria-hidden": "true" }), what);

// ---- Back: return to where you came from inside the app, or else to the page's parent ----
// Each history entry we create is numbered; entry 0 is wherever the app was opened.
let depth = 0, started = false, replacing = false;
/** Call on every route change. */
export function trackHistory() {
  const d = history.state?.d;
  if (typeof d === "number") depth = d;
  else { depth = !started || replacing ? depth : depth + 1; history.replaceState({ d: depth }, ""); }
  started = true; replacing = false;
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
