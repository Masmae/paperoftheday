// Archive: every day's pick and its runner-ups (data/archive.json, written by the daily run), by
// month, with search and filters; "Saved" lists the papers you saved in this browser.
import { h, kids, masthead, fmtShort, fmtMonth, getJSON, loading, savedList, toggleSaved, readSet, store, localToday, announce, icon } from "./dom.js";
import { dayInk, issueNumbers } from "./look.js";

/** A back issue's small cover: the weekday's ink and the issue number (a runner-up gets an outline). */
function miniCover(date, issue, also) {
  const ink = dayInk(date);
  const el = h("span", { class: "mini" + (also ? " also" : "") + (ink.inkText ? " ink-text" : ""), "aria-hidden": "true" },
    h("b", {}, issue ? String(issue) : ""), h("span", {}, new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })));
  el.style.setProperty("--cover", ink.cover);
  return el;
}

const FILTERS = [["", "Picks"], ["all", "All papers"], ["summary", "AI summary"], ["classic", "Classic"], ["saved", "Saved"]];
let query = "";             // kept while you move around the app

const hrefOf = (p) => `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}`;
const MATCH = {
  "": (p) => p.also == null,
  all: () => true,
  summary: (p) => p.summary,
  classic: (p) => p.classic,
};

export async function showArchive(ctx, filter = "", index = null) {
  const { view, sync } = ctx;
  if (!FILTERS.some(([k]) => k === filter)) filter = "";
  const wait = loading();
  view.replaceChildren(masthead("Archive", "", sync.getStatus()), wait);
  let papers = null;
  try { papers = (await getJSON("data/archive.json")).papers; }
  catch {
    // No archive file (yet): the picks from the index still work.
    if (index?.days?.length) papers = index.days.map((d) => ({ date: d.date, title: d.title, venue: d.venue, classic: d.classic, topics: [] }));
  }
  if (!ctx.alive()) return;
  if (!papers && filter !== "saved") { wait.replaceWith(h("p", { class: "empty" }, "Couldn't load the archive. Check your connection.")); return; }

  // Unread dots: papers from the day you first opened this version on, until you open them.
  const since = store.get("readSince", null) ?? (store.set("readSince", localToday()), localToday());
  const issues = issueNumbers((papers ?? []).filter((p) => p.also == null).map((p) => p.date));
  const read = readSet();

  const input = h("input", { id: "archive-q", class: "field search", type: "search", placeholder: "Search titles, journals, topics", autocomplete: "off", value: query });
  const count = h("p", { class: "note count", role: "status" });
  const list = h("div", { class: "archive-list" });
  const chips = h("div", { class: "chips filter", role: "group", "aria-label": "Show" });
  const drawChips = () => chips.replaceChildren(...FILTERS.map(([key, label]) =>
    h("button", { class: "chip" + (filter === key ? " on" : ""), "aria-pressed": String(filter === key), onclick: () => {
      filter = key;
      history.replaceState(history.state, "", `#/archive${key ? `/${key}` : ""}`);
      drawChips(); draw();
    } }, key === "saved" ? `${label} ${savedList().length}` : label)));

  function draw() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (text) => words.every((w) => text.toLowerCase().includes(w));
    if (filter === "saved") return drawSaved(words.length ? (s) => hit(`${s.title} ${s.venue ?? ""}`) : () => true);
    const rows = (papers ?? []).filter((p) => MATCH[filter](p) && (!words.length || hit(`${p.title} ${p.venue} ${(p.topics ?? []).join(" ")}`)));
    count.textContent = words.length || filter ? `${rows.length} paper${rows.length === 1 ? "" : "s"}` : "";
    if (!rows.length) return list.replaceChildren(h("p", { class: "empty" }, words.length ? `Nothing matches “${query.trim()}”.` : "Nothing here yet."));
    const out = [];
    let month = "";
    for (const p of rows) {
      if (p.date.slice(0, 7) !== month) { month = p.date.slice(0, 7); out.push(h("h2", { class: "section-title month" }, fmtMonth(p.date))); }
      const href = hrefOf(p);
      const unread = p.date >= since && !read[href];
      out.push(h("a", { class: "item issue-row", href }, miniCover(p.date, issues.get(p.date), p.also != null),
        h("div", { class: "t" }, unread ? h("span", { class: "dot", role: "img", "aria-label": "Not opened yet" }) : null, p.title),
        h("div", { class: "m" }, [fmtShort(p.date), p.venue, p.also != null ? "Also worth a look" : null, p.classic ? "Classic" : null, p.summary ? "AI summary" : null].filter(Boolean).join(" · "))));
    }
    list.replaceChildren(...out);
  }

  function drawSaved(keep) {
    const rows = savedList().filter(keep);
    count.textContent = "";
    if (!rows.length) return list.replaceChildren(h("p", { class: "empty" }, savedList().length ? `Nothing saved matches “${query.trim()}”.` : "Tap ☆ Save on a paper (or in Watching) to keep it here. Saved papers stay in this browser."));
    list.replaceChildren(...rows.map((s) => {
      const external = !s.href && s.from === "watching";
      const remove = h("button", { class: "link remove", "aria-label": `Remove “${s.title}” from Saved`, onclick: () => {
        toggleSaved(s); announce("Removed from Saved."); drawChips(); draw();
      } }, "Remove");
      return h("div", { class: "item saved-row" }, h("span", { class: "mini saved", "aria-hidden": "true" }, icon("starOn")),
        h("a", { class: "saved-link", href: external ? s.url : s.href ?? `#/day/${s.date}`, ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}) },
          h("div", { class: "t" }, s.title, external ? icon("out") : null),
          h("div", { class: "m" }, [s.from === "watching" ? "From Watching" : null, s.venue, s.date ? fmtShort(s.date) : null].filter(Boolean).join(" · "))),
        remove);
    }));
  }

  input.addEventListener("input", () => { query = input.value; draw(); });
  wait.replaceWith(...kids(h("label", { class: "sr-only", for: "archive-q" }, "Search the archive"), input, chips, count, list));
  drawChips(); draw();
}
