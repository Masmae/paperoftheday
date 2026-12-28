// Library: your research memory. Saved, Notebook (research checks, explanations, evidence answers,
// verdicts), History and All papers, with one search (titles, authors, journals, topics, DOIs,
// lessons and everything you wrote) and filters that combine. Every day's papers come from
// data/archive.json (written by the daily run); everything else is this browser's. "This week" is a
// reflection: what you can now explain, applied, still confuse, and what to check and compare.
import {
  h, kids, masthead, fmtShort, fmtMonth, getJSON, loading, savedList, toggleSaved, readingAll, notesAll, notesText, store,
  localToday, localDay, announce, icon, download, toast,
} from "./dom.js";
import { dayInk, issueNumbers } from "./look.js";
import { topicTags, conceptById } from "./topics.js";
import { bibtexAll, risAll } from "./cite.js";
import { addDays } from "./retrieval.js";
import { loadCourse } from "./coursedata.js";
import { skillOf } from "./course.js";
import * as P from "./progress.js";
import { STATE_LABEL, struggling } from "./mastery.js";

/** A back issue's small cover: the weekday's ink and the issue number (a runner-up gets an outline). */
function miniCover(date, issue, also) {
  const ink = dayInk(date);
  const el = h("span", { class: "mini" + (also ? " also" : "") + (ink.inkText ? " ink-text" : ""), "aria-hidden": "true" },
    h("b", {}, issue ? String(issue) : ""), h("span", {}, new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })));
  el.style.setProperty("--cover", ink.cover);
  return el;
}

const VIEWS = [["saved", "Saved"], ["notebook", "Notebook"], ["history", "History"], ["all", "All papers"]];
const ENTRY = { teachBack: "Explanation", evidence: "Evidence answer", verdict: "Verdict" };
const FACETS = [["picks", "Picks only"], ["summary", "AI summary"], ["figure", "Key figure"], ["classic", "Classic"], ["unopened", "Not opened"], ["notes", "With notes"]];
// Kept while you move around the app, so Back returns to the same list and search.
let query = "";
const facets = new Set();

const hrefOf = (p) => `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}`;
const STATE = { read: "Read", reading: "In progress", opened: "Opened" };

export async function showLibrary(ctx, arg = "", loadIndex) {
  const { view, sync } = ctx;
  if (arg === "week") return recap(ctx, loadIndex);
  // Old Archive filters (#/archive/summary …) arrive as views here.
  if (["picks", "summary", "classic"].includes(arg)) { facets.clear(); facets.add(arg); arg = "all"; }
  let mode = VIEWS.some(([k]) => k === arg) ? arg : savedList().length ? "saved" : "all";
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

  const segs = h("div", { class: "segmented wide", role: "group", "aria-label": "Show" });
  const drawSegs = () => segs.replaceChildren(...VIEWS.map(([k, label]) => h("button", { class: "seg", "aria-pressed": String(mode === k), onclick: () => {
    mode = k;
    history.replaceState(history.state, "", `#/library/${k}`);
    drawSegs(); drawFacets(); draw();
  } }, label)));
  const input = h("input", { id: "library-q", class: "field search", type: "search", placeholder: "Papers, lessons, your notes and notebook…", autocomplete: "off", value: query });
  const facetBox = h("div", { class: "chips facets", role: "group", "aria-label": "Filters" });
  const drawFacets = () => facetBox.replaceChildren(...(mode === "notebook" ? [] : FACETS).filter(([k]) => mode === "all" || !["picks", "unopened"].includes(k)).map(([k, label]) =>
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
    return (!facets.has("picks") || (p.date && p.also == null)) && (!facets.has("summary") || p.summary) && (!facets.has("figure") || p.figure)
      && (!facets.has("classic") || p.classic) && (!facets.has("unopened") || !reading[row.href]) && (!facets.has("notes") || notes[row.href]);
  };

  function rowsFor() {
    if (mode === "saved") return savedList().map((s) => ({ href: s.href ?? `#/day/${s.date}`, title: s.title, venue: s.venue, date: s.date, saved: s, paper: byHref.get(s.href) ?? s }));
    if (mode === "history") {
      return Object.entries(readingAll()).filter(([href]) => href.startsWith("#/")).map(([href, r]) => {
        const p = byHref.get(href);
        return { href, title: r.title ?? p?.title ?? href, venue: r.venue ?? p?.venue, date: r.date ?? p?.date, reading: r, paper: p ?? r };
      }).filter((r) => r.title && !r.href.startsWith("#/learn")).sort((a, b) => String(b.reading.seen ?? "").localeCompare(String(a.reading.seen ?? "")));
    }
    return papers.map((p) => ({ href: hrefOf(p), title: p.title, venue: p.venue, date: p.date, paper: p }));
  }

  /** The notebook: research checks to run (tick when done) and what you wrote in sessions. */
  function drawNotebook(words) {
    const nb = P.notebook();
    const match = (t) => !words.length || words.every((w) => t.toLowerCase().includes(w));
    const checks = nb.checks.filter((c) => match(`${c.text} ${c.title}`));
    const entries = nb.entries.filter((e) => match(`${e.title} ${e.prompt} ${e.text}`));
    count.textContent = words.length ? `${checks.length + entries.length} entr${checks.length + entries.length === 1 ? "y" : "ies"}` : "";
    drawTools([]);
    if (!checks.length && !entries.length) {
      list.replaceChildren(h("div", { class: "empty" }, h("p", {}, words.length ? `Nothing in your notebook matches “${query.trim()}”.` : "Research checks you save and what you write in sessions (explanations, evidence answers, verdicts) collect here, on this device."), h("a", { class: "btn", href: "#/session" }, "Today's session")));
      return;
    }
    list.replaceChildren(...kids(
      checks.length ? [h("h2", { class: "section-title month" }, "Research checks"), checks.map((c) => h("div", { class: "item check-row" + (c.done ? " done" : "") },
        h("label", { class: "tick" }, h("input", { type: "checkbox", checked: !!c.done, onchange: (e) => { P.toggleCheck(c.id, e.target.checked); announce(e.target.checked ? "Marked done." : "Not done."); } }), h("span", { class: "t" }, c.text)),
        h("div", { class: "m" }, h("a", { href: `#/learn/lesson/${c.from}` }, c.title), ` · saved ${fmtShort(c.at)}${c.done ? ` · done ${fmtShort(c.done)}` : ""}`),
        h("button", { class: "link remove", "aria-label": `Remove “${c.text}”`, onclick: () => { P.removeCheck(c.id); announce("Removed."); draw(); } }, "Remove")))] : null,
      entries.length ? [h("h2", { class: "section-title month" }, "What you wrote"), entries.map((e) => h("div", { class: "item entry-row" },
        h("div", { class: "m" }, `${ENTRY[e.kind] ?? e.kind} · ${fmtShort(e.at)}${e.rating ? ` · ${e.rating}` : ""}`),
        h("div", { class: "t" }, e.title), e.prompt ? h("p", { class: "note" }, e.prompt) : null, e.text ? h("p", { class: "takeaway" }, `“${e.text}”`) : null))] : null));
  }

  function draw() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (mode === "notebook") return drawNotebook(words);
    const all = rowsFor();
    const rows = all.filter((r) => facetOk(r) && (!words.length || words.every((w) => haystack(r).includes(w))));
    count.textContent = words.length || facets.size ? `${rows.length} paper${rows.length === 1 ? "" : "s"}` : "";
    drawTools(rows);
    const lessonHits = words.length && course ? [...course.specs.values()].filter((l) => words.every((w) => `${l.title} ${l.question} ${l.id}`.toLowerCase().includes(w))).slice(0, 3) : [];
    const lessons = lessonHits.length ? [h("h2", { class: "section-title month" }, "Lessons"),
      lessonHits.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` }, h("div", { class: "t" }, l.title), h("div", { class: "m" }, `Unit ${l.unit.n} · ${course.written.lessons.has(l.id) ? "ready" : "coming"}`)))] : [];
    if (!rows.length) return list.replaceChildren(...kids(lessons, emptyState(all.length, words.length > 0)));
    const out = [];
    if (mode === "history") {
      let group = "";
      const t = localToday(), week = addDays(t, -6);
      for (const r of rows) {
        const day = r.reading.opened ?? "";
        const g = day === t ? "Today" : day >= week ? "This week" : "Earlier";
        if (g !== group) { group = g; out.push(h("h2", { class: "section-title month" }, g)); }
        out.push(paperRow(r));
      }
    } else if (mode === "saved") out.push(...rows.map(savedRow));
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
    if (mode === "history") return h("div", { class: "empty" }, h("p", {}, "Papers you open appear here, with where you got to."), h("a", { class: "btn", href: "#/" }, "Today's paper"));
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
  const week = weekSummary();
  wait.replaceWith(...kids(segs,
    h("a", { class: "week-row", href: "#/library/week" }, h("span", { class: "k" }, "This week"), h("span", { class: "t" }, week), icon("next")),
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

// ---------------------------------------------------------------- this week

const inWeek = (t) => !!t && localDay(t) >= addDays(localToday(), -6);
function weekSummary() {
  const sessions = Object.keys(P.sessionLog()).filter(inWeek).length;
  const read = Object.values(readingAll()).filter((r) => r.state === "read" && inWeek(r.readAt)).length;
  const skills = Object.values(P.skillRecords()).filter((r) => ["understood", "retained"].includes(r.state) && (inWeek(r.at?.understood) || inWeek(r.at?.retained))).length;
  const parts = [sessions ? `${sessions} session${sessions === 1 ? "" : "s"}` : null, skills ? `${skills} skill${skills === 1 ? "" : "s"} shown` : null, read ? `${read} read` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Your reflection";
}

/**
 * A reflection on the last 7 days: what you can now explain, what you applied independently, what
 * you're still confusing, one idea to check in your research, and two papers worth comparing. No streaks.
 */
async function recap(ctx, loadIndex) {
  const { view, sync } = ctx;
  view.replaceChildren(masthead("This week", `${fmtShort(addDays(localToday(), -6))} – ${fmtShort(localToday())}`, sync.getStatus(), { href: "#/library" }), loading());
  let papers = [], course = null;
  try { papers = (await getJSON("data/archive.json")).papers; } catch { /* offline */ }
  try { course = await loadCourse(); } catch { /* offline */ }
  if (!ctx.alive()) return;
  view.lastChild.remove();
  const label = (s) => (course ? skillOf(course.course, s)?.label : null) ?? s;
  const recs = P.skillRecords();
  const explain = Object.entries(recs).filter(([, r]) => ["understood", "retained"].includes(r.state) && (inWeek(r.at?.understood) || inWeek(r.at?.retained)));
  const applied = Object.entries(recs).filter(([, r]) => (r.log ?? []).some((x) => x.independent && x.ok && !x.hinted && inWeek(x.d)));
  const confusing = [...new Set(P.misses().filter((x) => inWeek(x.d)).map((x) => x.text))].slice(0, 4);
  const stuck = struggling(recs);
  const check = P.notebook().checks.find((c) => !c.done);
  const reading = readingAll();
  const opened = papers.filter((p) => inWeek(reading[hrefOf(p)]?.seen ?? reading[hrefOf(p)]?.opened));
  // Two papers worth comparing: recent ones (opened first) sharing the most topics.
  const pool = (opened.length >= 2 ? opened : papers.slice(0, 20)).filter((p) => p.tags?.length);
  let pair = null, best = 0;
  for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
    const n = pool[i].tags.filter((t) => pool[j].tags.includes(t)).length;
    if (n > best) { best = n; pair = [pool[i], pool[j]]; }
  }
  const sessions = Object.entries(P.sessionLog()).filter(([d]) => inWeek(d));
  const stat = (n, what) => h("div", { class: "stat" }, h("b", {}, String(n)), h("span", {}, what));
  const link = (href, title, m) => h("a", { class: "item", href }, h("div", { class: "t" }, title), m ? h("div", { class: "m" }, m) : null);
  view.append(...kids(
    h("div", { class: "stats" }, stat(sessions.length, "sessions"), stat(explain.length, "skills shown"), stat(applied.length, "applied"), stat(Object.values(reading).filter((r) => r.state === "read" && inWeek(r.readAt)).length, "papers read")),
    h("h2", { class: "section-title" }, "What you can now explain"),
    explain.length ? h("ul", { class: "skill-states" }, explain.map(([s, r]) => h("li", {}, h("span", {}, label(s)), h("span", { class: `state ${r.state}` }, STATE_LABEL[r.state]))))
      : h("p", { class: "note" }, "Nothing shown independently yet this week. A skill counts as understood when you solve a new problem on it without hints."),
    h("h2", { class: "section-title" }, "What you applied independently"),
    applied.length ? h("ul", { class: "plain" }, applied.map(([s]) => h("li", {}, label(s)))) : h("p", { class: "note" }, "No unaided applications this week."),
    h("h2", { class: "section-title" }, "What you're still confusing"),
    confusing.length || stuck.length ? h("ul", { class: "plain" }, [...confusing.map((t) => h("li", {}, t)), ...stuck.filter((s) => !confusing.length).map((s) => h("li", {}, `${label(s)} (recent misses)`))])
      : h("p", { class: "note" }, "No repeated misses this week."),
    h("h2", { class: "section-title" }, "One idea to check in your research"),
    check ? h("div", { class: "card" }, h("p", {}, check.text), h("a", { class: "link", href: "#/library/notebook" }, "In your notebook", icon("next"))) : h("p", { class: "note" }, "Save a research check from a lesson's “Apply it to your work”."),
    h("h2", { class: "section-title" }, "Two papers worth comparing"),
    pair ? [pair.map((p) => link(hrefOf(p), p.title, `${fmtShort(p.date)} · ${p.venue}`)), h("p", { class: "note" }, `Both on ${pair[0].tags.filter((t) => pair[1].tags.includes(t)).map((t) => conceptById(t)?.label ?? t).join(", ")}.`)] : h("p", { class: "note" }, "Not enough papers yet.")));
}
