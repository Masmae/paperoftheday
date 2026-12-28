// Library: every paper in one place. Saved, All papers and Watching (the inbox of papers matching
// your rules, js/watch.js), with one search (titles, authors, journals, topics, DOIs, lessons and
// your notes) and filters that combine, including History (what you opened, latest first). Every
// day's papers come from data/archive.json (written by the daily run); everything else is this browser's.
import {
  h, kids, masthead, fmtShort, fmtMonth, getJSON, loading, savedList, toggleSaved, readingAll, notesAll, notesText, store,
  localToday, localDay, announce, icon, download, toast,
} from "./dom.js";
import { dayInk, issueNumbers } from "./look.js";
import { topicTags, conceptById } from "./topics.js";
import { bibtexAll, risAll } from "./cite.js";
import { addDays } from "./retrieval.js";
import { loadCourse } from "./coursedata.js";
import { TRACKS } from "./curriculum.js";
import { showWatching } from "./watch.js";

/** A back issue's small cover: the weekday's ink and the issue number (a runner-up gets an outline). */
function miniCover(date, issue, also) {
  const ink = dayInk(date);
  const el = h("span", { class: "mini" + (also ? " also" : "") + (ink.inkText ? " ink-text" : ""), "aria-hidden": "true" },
    h("b", {}, issue ? String(issue) : ""), h("span", {}, new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })));
  el.style.setProperty("--cover", ink.cover);
  return el;
}

const VIEWS = [["saved", "Saved"], ["all", "All papers"], ["watching", "Watching"]];
const FACETS = [["history", "History"], ["picks", "Picks only"], ["summary", "AI summary"], ["figure", "Key figure"], ["classic", "Classic"], ["unopened", "Not opened"], ["notes", "With notes"]];
// Kept while you move around the app, so Back returns to the same list and search.
let query = "";
const facets = new Set();

const hrefOf = (p) => `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}`;
const STATE = { read: "Read", reading: "In progress", opened: "Opened" };

export async function showLibrary(ctx, arg = "", loadIndex) {
  const { view, sync } = ctx;
  // Old Archive filters (#/archive/summary …) arrive as views here.
  if (["picks", "summary", "classic"].includes(arg)) { facets.clear(); facets.add(arg); arg = "all"; }
  let mode = VIEWS.some(([k]) => k === arg) ? arg : savedList().length ? "saved" : "all";
  const segsFor = (current) => h("div", { class: "segmented wide", role: "group", "aria-label": "Show" }, VIEWS.map(([k, label]) =>
    h("a", { class: "seg", href: `#/library/${k}`, "aria-current": current === k ? "page" : null, onclick: (e) => { if (k === "watching" || current === "watching") return; e.preventDefault(); mode = k; history.replaceState(history.state, "", `#/library/${k}`); drawSegs(); drawFacets(); draw(); } }, label)));
  if (mode === "watching") return showWatching(ctx, null, null, [masthead("Library", "", sync.getStatus()), segsFor("watching")]);
  const wait = loading();
  view.replaceChildren(masthead("Library", "", sync.getStatus()), wait);
  let papers = null;
  try { papers = (await getJSON("data/archive.json")).papers; }
  catch {
    // No archive file (yet): the picks from the index still work.
    try { papers = (await loadIndex()).days.map((d) => ({ date: d.date, title: d.title, venue: d.venue, classic: d.classic, topics: [] })); } catch { papers = []; }
  }
  let course = null;
  try { course = await loadCourse(); } catch { /* lessons just aren't searched */ }
  if (!ctx.alive()) return;

  const byHref = new Map(papers.map((p) => [hrefOf(p), p]));
  const issues = issueNumbers(papers.filter((p) => p.also == null).map((p) => p.date));
  const tagLabels = (p) => (p.tags ?? topicTags(p).map((t) => t.id)).map((id) => conceptById(id)?.label ?? id);

  let segs = segsFor(mode);
  const drawSegs = () => { const fresh = segsFor(mode); segs.replaceWith(fresh); segs = fresh; };
  const input = h("input", { id: "library-q", class: "field search", type: "search", placeholder: "Papers, authors, topics, lessons, your notes…", autocomplete: "off", value: query });
  const facetBox = h("div", { class: "chips facets", role: "group", "aria-label": "Filters" });
  const drawFacets = () => facetBox.replaceChildren(...FACETS.filter(([k]) => mode === "all" || !["picks", "unopened", "history"].includes(k)).map(([k, label]) =>
    h("button", { class: "chip" + (facets.has(k) ? " on" : ""), "aria-pressed": String(facets.has(k)), onclick: () => {
      if (facets.has(k)) facets.delete(k); else facets.add(k);
      drawFacets(); draw();
    } }, label)));
  const count = h("p", { class: "note count", role: "status" });
  const list = h("div", { class: "archive-list" });
  const tools = h("div", { class: "library-tools" });

  // What a row is searched by: the paper's own details plus your notes on it.
  const haystack = (row) => {
    const p = row.paper ?? {};
    return [row.title, row.venue, p.authors?.join(" "), p.doi, (p.topics ?? []).join(" "), p.tags ? tagLabels(p).join(" ") : "", notesText(notesAll()[row.href])].join(" ").toLowerCase();
  };
  const facetOk = (row) => {
    const p = row.paper ?? {}, reading = readingAll(), notes = notesAll();
    return (!facets.has("history") || reading[row.href]) && (!facets.has("picks") || (p.date && p.also == null)) && (!facets.has("summary") || p.summary) && (!facets.has("figure") || p.figure)
      && (!facets.has("classic") || p.classic) && (!facets.has("unopened") || !reading[row.href]) && (!facets.has("notes") || notes[row.href]);
  };

  function rowsFor() {
    if (mode === "saved") return savedList().map((s) => ({ href: s.href ?? `#/day/${s.date}`, title: s.title, venue: s.venue, date: s.date, saved: s, paper: byHref.get(s.href) ?? s }));
    const rows = papers.map((p) => ({ href: hrefOf(p), title: p.title, venue: p.venue, date: p.date, paper: p }));
    if (!facets.has("history")) return rows;
    const r = readingAll();
    return rows.filter((x) => r[x.href]).sort((x, y) => String(r[y.href].seen ?? r[y.href].opened ?? "").localeCompare(String(r[x.href].seen ?? r[x.href].opened ?? "")));
  }

  function draw() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const all = rowsFor();
    const rows = all.filter((r) => facetOk(r) && (!words.length || words.every((w) => haystack(r).includes(w))));
    count.textContent = words.length || facets.size ? `${rows.length} paper${rows.length === 1 ? "" : "s"}` : "";
    drawTools(rows);
    const lessonHits = words.length && course ? [...course.specs.values()].filter((l) => words.every((w) => `${l.title} ${l.focus ?? ""} ${l.id}`.toLowerCase().includes(w))).slice(0, 3) : [];
    const lessons = lessonHits.length ? [h("h2", { class: "section-title month" }, "Lessons"),
      lessonHits.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` }, h("div", { class: "t" }, l.title), h("div", { class: "m" }, `${TRACKS[l.track]} · ${l.unit.title} · ${course.written.lessons.has(l.id) ? "ready" : "planned"}`)))] : [];
    if (!rows.length) return list.replaceChildren(...kids(lessons, emptyState(all.length, words.length > 0)));
    const out = [];
    if (mode === "saved") out.push(...rows.map(savedRow));
    else {
      let month = "";
      for (const r of rows) {
        if (r.date.slice(0, 7) !== month) { month = r.date.slice(0, 7); out.push(h("h2", { class: "section-title month" }, fmtMonth(r.date))); }
        out.push(paperRow(r));
      }
    }
    list.replaceChildren(...kids(lessons, out));
  }

  const meta = (r) => {
    const p = r.paper ?? {}, st = readingAll()[r.href]?.state, n = notesAll()[r.href];
    return [r.date ? fmtShort(r.date) : null, r.venue, p.also != null ? "Also worth a look" : null, p.classic ? "Classic" : null, p.summary ? "AI summary" : null,
      mode !== "all" && st ? STATE[st] : null, n?.takeaway || n?.highlights?.length ? "notes" : null].filter(Boolean).join(" · ");
  };
  const paperRow = (r) => {
    const p = r.paper ?? {}, day = r.href.startsWith("#/day/");
    const unread = mode === "all" && !readingAll()[r.href];
    const takeaway = notesAll()[r.href]?.takeaway;
    return h("a", { class: "item issue-row", href: r.href },
      day ? miniCover(r.date, issues.get(r.date), p.also != null) : h("span", { class: "mini saved", "aria-hidden": "true" }, icon("next")),
      h("div", { class: "t" }, unread ? h("span", { class: "dot", role: "img", "aria-label": "Not opened yet" }) : null, r.title),
      h("div", { class: "m" }, meta(r)),
      takeaway ? h("p", { class: "takeaway" }, `“${takeaway}”`) : null);
  };
  const savedRow = (r) => {
    const s = r.saved;
    const remove = h("button", { class: "link remove", "aria-label": `Remove “${s.title}” from Saved`, onclick: () => {
      toggleSaved(s); announce("Removed from Saved."); drawSegs(); draw();
    } }, "Remove");
    const takeaway = notesAll()[r.href]?.takeaway;
    return h("div", { class: "item saved-row" }, h("span", { class: "mini saved", "aria-hidden": "true" }, icon("starOn")),
      h("a", { class: "saved-link", href: r.href },
        h("div", { class: "t" }, s.title),
        h("div", { class: "m" }, [s.from === "watching" ? "From Watching" : null, meta(r)].filter(Boolean).join(" · ")),
        takeaway ? h("p", { class: "takeaway" }, `“${takeaway}”`) : null),
      remove);
  };

  /** Empty states say what to do next, and searches with no hits offer a way out. */
  function emptyState(total, searching) {
    const clear = h("button", { class: "btn", onclick: () => { query = ""; input.value = ""; facets.clear(); drawFacets(); draw(); input.focus(); } }, "Clear search and filters");
    const where = VIEWS.find(([k]) => k === mode)[1];
    if (total && (searching || facets.size)) {
      return h("div", { class: "empty" }, h("p", {}, searching ? `Nothing in ${where} matches “${query.trim()}”${facets.size ? " with these filters" : ""}.` : `Nothing in ${where} with these filters.`),
        h("div", { class: "actions" }, mode !== "all" ? h("button", { class: "btn primary", onclick: () => { mode = "all"; history.replaceState(history.state, "", "#/library/all"); drawSegs(); drawFacets(); draw(); } }, "Search all papers") : null, clear));
    }
    if (mode === "saved") return h("div", { class: "empty" }, h("p", {}, "Nothing saved yet. Tap ☆ Save on a paper to keep it here, in this browser."), h("a", { class: "btn", href: "#/" }, "Today's paper"));
    return h("div", { class: "empty" }, h("p", {}, "No papers yet."));
  }

  /** Saved can be exported as citations (BibTeX or RIS), for Zotero or a manuscript. */
  function drawTools(rows) {
    if (mode !== "saved" || !rows.length) return tools.replaceChildren();
    const exp = (kind) => h("button", { class: "btn", onclick: async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const full = await fullPapers(rows);
      btn.disabled = false;
      if (kind === "bib") download("paperoftheday-saved.bib", bibtexAll(full), "application/x-bibtex");
      else download("paperoftheday-saved.ris", risAll(full), "application/x-research-info-systems");
      toast(`${full.length} citation${full.length === 1 ? "" : "s"} exported.`);
    } }, kind === "bib" ? "BibTeX" : "RIS");
    tools.replaceChildren(h("span", { class: "label" }, `Export ${rows.length === savedList().length ? "all saved" : `these ${rows.length}`}:`), exp("bib"), exp("ris"));
  }

  input.addEventListener("input", () => { query = input.value; draw(); });
  wait.replaceWith(...kids(segs,
    h("label", { class: "sr-only", for: "library-q" }, "Search the library"), input, facetBox, count, tools, list));
  drawSegs(); drawFacets(); draw();
}

/** Full details of saved papers for citations: from their day files (or the snapshot saved from Watching). */
async function fullPapers(rows) {
  const days = new Map();
  const out = [];
  for (const r of rows) {
    const m = r.href.match(/^#\/day\/(\d{4}-\d{2}-\d{2})(?:\/(\d))?$/);
    if (m) {
      if (!days.has(m[1])) days.set(m[1], await getJSON(`data/${m[1]}.json`).catch(() => null));
      const rec = days.get(m[1]);
      const p = rec ? (m[2] == null ? rec.paper : rec.also?.[Number(m[2])]) : null;
      if (p) { out.push(p); continue; }
    }
    out.push({ authors: [], ...r.saved, title: r.title, venue: r.venue, date: r.date });
  }
  return out;
}
