// Paper of the Day — reads data/index.json and data/<date>.json (built daily by GitHub Actions).
import {
  h, fmtDate, fmtShort, fmtMonthShort, localToday, authorLine, getJSON, masthead, trackHistory, restoreScroll, loading,
  gearLink, backButton, icon, store, isSaved, toggleSaved, saveLabel, announce,
} from "./js/dom.js";
import { mathText } from "./js/math.js";
import { dayInk, issueNumbers, seedOf } from "./js/look.js";
import { stripPlot } from "./js/art.js";
import * as sync from "./js/sync.js";
import { showWatching } from "./js/watch.js";
import { showLearn } from "./js/learn.js";
import { showNotebook } from "./js/notebook.js";
import { showBakeoff } from "./js/bakeoff.js";
import { migrate, redirect, TRACKS } from "./js/curriculum.js";
import { nextLesson } from "./js/tree.js";
import { loadCourse } from "./js/coursedata.js";
import { readSet, lastTrack, lastLesson } from "./js/progress.js";
import { readingEstimate } from "./js/text.js";
import { showSettings } from "./js/settings.js";
import { showLibrary } from "./js/library.js";
import { readerView } from "./js/reader.js";
import { keepFresh } from "./js/update.js";

const view = document.getElementById("view");
const SITE = "Paper of the Day";
let index = null;                   // data/index.json, once loaded
let indexLoad = null;
const loadIndex = () => (indexLoad ??= getJSON("data/index.json").then((i) => (index = i)).catch((e) => { indexLoad = null; throw e; }));

// Why a paper has no AI summary (the day file says; older days don't). Said quietly: the abstract is right there.
const NO_SUMMARY = {
  nofulltext: "No AI summary: there's no free full text.",
  failed: "No AI summary yet: the AI didn't answer. It's added when it's back.",
  nokey: "AI summaries are off for now.",
};

/** The page's own address, for sharing. */
const appLink = (date, which) => `${location.origin}${location.pathname}#/day/${date}${which === null ? "" : `/${which}`}`;

/** The colours of a day (its weekday's ink): the cover, and the accent for this page. */
function setInk(date) {
  const ink = dayInk(date), st = document.documentElement.style;
  st.setProperty("--day-light", ink.light);
  st.setProperty("--day-dark", ink.dark);
  return ink;
}
let issues = null;          // date → issue number, from the index
const issueOf = (date) => (issues ??= issueNumbers(index.days.map((d) => d.date))).get(date);

/** The kicker: Classic / Also worth a look, the venue, preprint, and the date or version. */
function kickerParts(p, which) {
  const dateLabel = p.classic ? `${p.year} · ${p.citations.toLocaleString()} citations`
    : p.version > 1 && p.firstPosted ? `v${p.version} · first posted ${fmtMonthShort(p.firstPosted)}`
      : p.date ? fmtShort(p.date) : null;
  return [which !== null ? h("span", { class: "chip" }, "Also worth a look") : null, p.classic ? h("span", { class: "chip" }, "Classic") : null,
    h("span", { class: "chip venue" }, p.venue), p.preprint ? h("span", { class: "chip" }, "Preprint") : null, dateLabel ? h("span", { class: "chip" }, dateLabel) : null];
}

/** The day's cover: the issue number and date, then the pick's title, in the weekday's ink. */
function cover(rec, p, back, isToday) {
  const ink = setInk(rec.date), issue = issueOf(rec.date);
  const el = h("header", { class: "masthead cover" + (ink.inkText ? " ink-text" : "") },
    issue ? h("span", { class: "numeral", "aria-hidden": "true" }, String(issue)) : null,
    h("div", { class: "cover-bar" }, back ? backButton(back.href) : null, gearLink(sync.getStatus())),
    h("h1", { tabindex: "-1" }, "Paper", h("span", { class: "sr-only" }, " of the Day")),
    h("p", { class: "issue" }, issue ? h("span", {}, `No. ${issue}`) : null, h("span", {}, fmtDate(rec.date))),
    isToday && rec.date < localToday() ? h("p", { class: "stale" }, `No new paper yet today. This is the one from ${fmtShort(rec.date)}.`) : null,
    h("p", { class: "chips kicker" }, kickerParts(p, null)),
    h("h2", { class: "title" }, p.title),
    h("p", { class: "authors" }, authorLine(p)));
  el.style.setProperty("--cover", ink.cover);
  return el;
}

// `which` is null for the day's pick, or the index of a runner-up ("Also worth a look").
function paperView(ctx, rec, which) {
  const p = which === null ? rec.paper : rec.also[which];
  const href = (i) => `#/day/${rec.date}${i === null ? "" : `/${i}`}`;
  const others = [{ q: rec.paper, i: null }, ...(rec.also ?? []).map((q, i) => ({ q, i }))].filter(({ i }) => i !== which);
  const pos = index.days.findIndex((d) => d.date === rec.date);
  const older = index.days[pos + 1], newer = pos > 0 ? index.days[pos - 1] : null;
  const pick = which === null;

  // How the paper was picked: optional provenance, folded away at the end.
  const provenance = pick ? h("details", { class: "fold provenance" }, h("summary", {}, "How this paper was picked"),
    p.reasons?.length ? h("div", { class: "chips matched" }, h("span", { class: "chips-label" }, "Matched on"), p.reasons.map((r) => h("span", { class: "chip" }, r))) : null,
    h("figure", { class: "pick-figure" },
      rec.candidates > 1 ? [stripPlot(rec.candidates, seedOf(rec.date)), h("div", { class: "axis", "aria-hidden": "true" }, h("span", {}, `${rec.candidates.toLocaleString()} candidates`), h("span", {}, "the pick"))] : null,
      h("figcaption", { class: "note" }, rec.pickedBy === "score" ? `Picked by relevance score from ${rec.candidates} candidates.` : `Picked by AI (${rec.pickedBy}) from ${rec.candidates} candidates.`,
        rec.filledOn ? ` This day was missed on schedule; it was picked on ${fmtShort(rec.filledOn)} from papers that were out by ${fmtShort(rec.date)}.` : ""))) : null;

  return readerView(ctx, p, {
    href: href(which), date: rec.date, shareUrl: appLink(rec.date, which),
    fulltext: `data/fulltext/${rec.date}${which === null ? "" : `-${which}`}.json`,
    saveEntry: { date: rec.date },
    head: pick ? null : h("div", { class: "paper-head" }, h("p", { class: "chips kicker" }, kickerParts(p, which)), h("h2", { class: "title" }, p.title), h("p", { class: "authors" }, authorLine(p))),
    tldr: p.summary ? null : p.tldr, why: p.summary ? null : p.why,
    noSummary: NO_SUMMARY[p.summaryStatus] ?? "No AI summary for this paper.",
    othersTitle: pick ? "Also worth a look" : "More from this day",
    others: others.map(({ q, i }) => ({ title: q.title, href: href(i),
      meta: [i === null ? "Paper of the Day" : null, q.venue, q.preprint ? "preprint" : null, q.summary ? "AI summary" : null].filter(Boolean).join(" · ") })),
    tail: [
      pick && (older || newer) ? h("nav", { class: "day-nav", "aria-label": "Other days" },
        older ? h("a", { class: "btn", href: `#/day/${older.date}`, "aria-label": `Previous day, ${fmtShort(older.date)}` }, icon("back"), fmtShort(older.date)) : h("span", {}),
        newer ? h("a", { class: "btn", href: `#/day/${newer.date}`, "aria-label": `Next day, ${fmtShort(newer.date)}` }, fmtShort(newer.date), icon("next")) : null) : null,
      provenance,
    ],
  });
}

/**
 * Today: a small cover (the weekday's ink and the issue number), then the day's paper first, one
 * line to continue the syllabus, and the other picks. The full cover is on the issue's page.
 */
async function showToday(ctx) {
  const wait = loading();
  const head = masthead(SITE, fmtDate(localToday()), sync.getStatus());
  view.replaceChildren(head, wait);
  try { await loadIndex(); } catch {
    if (ctx.alive()) wait.replaceWith(failed("Couldn't load the papers. Check your connection."));
    return;
  }
  if (!ctx.alive()) return;
  const date = index.days[0]?.date;
  let rec = null;
  if (date) { try { rec = await getJSON(`data/${date}.json`); } catch { /* the rest still works */ } }
  if (!ctx.alive()) return;
  const ink = setInk(date ?? localToday()), issue = date ? issueOf(date) : null;
  const small = h("header", { class: "masthead cover mini-cover" + (ink.inkText ? " ink-text" : "") },
    issue ? h("span", { class: "numeral", "aria-hidden": "true" }, String(issue)) : null,
    h("div", { class: "cover-bar" }, h("h1", { tabindex: "-1" }, "Paper", h("span", { class: "sr-only" }, " of the Day")), gearLink(sync.getStatus())),
    h("p", { class: "issue" }, issue ? h("span", {}, `No. ${issue}`) : null, h("span", {}, fmtDate(localToday()))));
  small.style.setProperty("--cover", ink.cover);
  const hadFocus = head.contains(document.activeElement);
  head.replaceWith(small);
  if (hadFocus) small.querySelector("h1").focus({ preventScroll: true });
  const p = rec?.paper;
  const est = p ? readingEstimate(p) : null;
  let paperCard = h("p", { class: "empty" }, "No paper yet — the first one arrives with the next daily run.");
  if (p) {
    const href = `#/day/${date}`;
    const save = h("button", { class: "btn", "aria-pressed": String(isSaved(p.url)), onclick: () => {
      const on = toggleSaved({ url: p.url, title: p.title, venue: p.venue, date, href });
      save.setAttribute("aria-pressed", String(on)); save.replaceChildren(...saveLabel(on));
      announce(on ? "Saved. It's in Library, under Saved." : "Removed from Saved.");
    } }, saveLabel(isSaved(p.url)));
    const lede = p.summary?.tldr ?? p.tldr;
    paperCard = h("article", { class: "today-paper" },
      h("p", { class: "chips kicker" }, kickerParts(p, null)),
      date < localToday() ? h("p", { class: "note" }, `No new paper yet today. This is the one from ${fmtShort(date)}.`) : null,
      h("h2", { class: "title" }, h("a", { href }, p.title)),
      lede ? h("p", { class: "tldr" }, mathText(lede)) : null,
      p.summary?.why && p.summary.why !== lede ? h("p", { class: "why-line" }, mathText(firstSentence(p.summary.why))) : null,
      h("div", { class: "actions" },
        h("a", { class: "btn primary", href }, p.summary ? "Read summary" : "Read abstract", est ? h("span", { class: "btn-meta" }, `${est.minutes} min`) : null),
        h("a", { class: "btn", href, onclick: () => { try { sessionStorage.setItem("potd.listen", href); } catch { /* private mode */ } } }, icon("headphones"), "Listen"),
        save));
  }
  const cont = h("div", { class: "today-continue" });
  const also = (rec?.also ?? []).map((q, i) => h("a", { class: "item also-row", href: `#/day/${date}/${i}` },
    h("div", { class: "t" }, q.title),
    q.summary?.tldr || q.why ? h("p", { class: "why-line" }, mathText(firstSentence(q.summary?.tldr ?? q.why))) : null,
    h("div", { class: "m" }, [q.venue, q.preprint ? "preprint" : null, q.summary ? "AI summary" : null].filter(Boolean).join(" · "))));
  wait.replaceWith(...[paperCard, cont, also.length ? [h("h2", { class: "section-title" }, "Also worth reading"), ...also] : null].flat().filter(Boolean));
  // One line to continue the syllabus: the track you read last, or the other if it has nothing new.
  loadCourse().then(({ curriculum, tree, specs, written, index: lx }) => {
    if (!ctx.alive()) return;
    const read = readSet(), first = lastTrack();
    const line = (l, t, label) => cont.replaceChildren(h("a", { class: "continue", href: `#/learn/lesson/${l.id}` },
      h("span", { class: "k" }, label), h("span", { class: "t" }, mathText(l.title)),
      h("span", { class: "m" }, `${tree.nodes.get(l.id)?.area.title ?? l.unit.title}${written.lessons.has(l.id) ? ` · ${lx.lessons[l.id]?.minutes ?? 10} min` : " · being written"}`), icon("next")));
    for (const t of [first, first === "bio" ? "ml" : "bio"]) {
      const l = specs.get(nextLesson(tree, t, written.lessons, read, lastLesson(t)));
      if (l) return line(l, t, `Continue ${TRACKS[t]}`);
    }
    // Nothing written yet that you haven't read: where the track goes next.
    const t = curriculum.tracks.find((x) => x.id === first);
    const l = t?.units.flatMap((u) => u.lessons.filter((x) => !x.extra).map((x) => ({ ...x, unit: u }))).find((x) => !read.has(x.id));
    if (l) line(l, first, `Up next in ${TRACKS[first]}`);
  }).catch(() => { /* offline without the course: nothing to continue */ });
}
const firstSentence = (t) => { const m = String(t).match(/^.*?[.!?](?=\s|$)/); return m ? m[0] : String(t); };

/** "Couldn't load" with a Try again button. */
const failed = (text) => h("div", { class: "empty" }, h("p", {}, text), h("button", { class: "btn", onclick: () => route() }, "Try again"));

async function showDay(ctx, date, which = null, sub = false) {
  const isToday = !sub && which === null;
  // Today's page is top level; an older day goes back to the Library; a runner-up to its day.
  const back = which !== null ? { href: `#/day/${date}` } : sub ? { href: date === index?.days[0]?.date ? "#/" : "#/library/all" } : null;
  let head = masthead(which !== null ? "Also worth a look" : SITE, date ? fmtDate(date) : "", sync.getStatus(), back);
  const wait = loading();
  view.replaceChildren(head, wait);
  try { await loadIndex(); } catch {
    if (ctx.alive()) wait.replaceWith(failed("Couldn't load the papers. Check your connection."));
    return;
  }
  if (!ctx.alive()) return;
  if (!date) {
    date = index.days[0]?.date;
    if (!date) { wait.replaceWith(h("p", { class: "empty" }, "No paper yet — the first one arrives with the next daily run.")); return; }
    head.append(h("p", { class: "date" }, fmtDate(date)));
  }
  let rec;
  try { rec = await getJSON(`data/${date}.json`); } catch {
    if (ctx.alive()) wait.replaceWith(failed("Couldn't load this day. Check your connection."));
    return;
  }
  if (!ctx.alive()) return;          // you went to another page while this loaded
  if (which !== null && !rec.also?.[which]) which = null;
  if (!isToday) document.title = `${fmtShort(date)} · ${SITE}`;
  if (which === null) {
    // The day's pick gets its cover in place of the plain header (keeping focus on the title).
    const fresh = cover(rec, rec.paper, back, isToday);
    const hadFocus = head.contains(document.activeElement);
    head.replaceWith(fresh);
    head = fresh;
    if (hadFocus) fresh.querySelector("h1").focus({ preventScroll: true });
  } else setInk(rec.date);
  wait.replaceWith(...paperView({ ...ctx, isToday }, rec, which).flat(3).filter(Boolean));
}

// Each navigation gets a number; a page that finishes loading after you've moved on draws nothing.
let nav = 0, first = true;
const TITLES = { watching: "Watching", learn: "Learn", library: "Library", notebook: "Notebook", settings: "Settings" };
// Each section wears its own accent (see DESIGN.md): the day's ink, Figure teal, or Stain eosin.
const sectionOf = (page, sub) => (page === "day" && /^\d$/.test(sub ?? "") ? "also" : page === "day" || !page ? "today" : page);
// Old addresses (shared links, bookmarks) still work.
const ARCHIVE = { "": "picks", all: "all", summary: "summary", classic: "classic", saved: "saved" };

let known = null;           // { known: Set of lesson ids, links, methods: Set } for old addresses, once the course has loaded
async function route() {
  const [, page = "", arg, sub] = (location.hash || "#/").split("/");
  if (page === "saved") return location.replace("#/library/saved");
  if (page === "archive") return location.replace(`#/library/${ARCHIVE[arg ?? ""] ?? "all"}`);
  if (["session", "watching", "library", "learn"].includes(page)) {
    // Addresses from older versions of the app (bookmarks, shared links, the history).
    if (!known && page === "learn" && (arg === "lesson" || arg === "ref")) {
      try { const c = await loadCourse(); known = { known: new Set(c.specs.keys()), links: c.links, methods: c.written.methods }; } catch { /* offline: the page says so */ }
    }
    const to = redirect(location.hash, known ?? { known: new Set(), links: {}, methods: new Set() });
    if (to && (known || !(page === "learn" && (arg === "lesson" || arg === "ref")))) return location.replace(to);
  }
  trackHistory();
  const id = ++nav;
  const ctx = { view, sync, meReady, alive: () => id === nav };
  const tab = page === "day" ? (index?.days[0]?.date === arg && sub == null ? "today" : "library") : page === "watching" ? "library" : page || "today";
  document.querySelectorAll(".tabs a").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  document.title = TITLES[page] ? `${TITLES[page]} · ${SITE}` : SITE;
  document.body.dataset.section = page === "watching" && arg === "paper" ? "also" : page === "notebook" || page === "bakeoff" ? "learn" : sectionOf(page, sub);
  setInk(localToday());
  view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
  window.scrollTo(0, 0);
  const done = page === "watching" ? showWatching(ctx, arg, sub)
    : page === "learn" ? showLearn(ctx, arg, sub)
      : page === "settings" ? showSettings(ctx)
        : page === "library" ? showLibrary(ctx, arg ?? "", loadIndex)
          : page === "notebook" ? showNotebook(ctx, arg)
            : page === "bakeoff" ? showBakeoff(ctx, arg)
            : page === "day" && arg ? showDay(ctx, arg, /^\d$/.test(sub ?? "") ? Number(sub) : null, true)
              : showToday(ctx);
  // Each page draws its header at once: move focus there so screen readers start on the new page.
  if (!first) view.querySelector("h1")?.focus({ preventScroll: true });
  first = false;
  await done;
  if (ctx.alive()) restoreScroll();
}

// Your data (watch rules, lesson progress) loads in the background; Learn waits for it, and the
// header's sync mark is refreshed when it arrives.
sync.onChange(() => {
  const fresh = masthead("x", "", sync.getStatus()).querySelector(".gear");
  document.querySelectorAll(".masthead .gear").forEach((g) => g.replaceWith(fresh.cloneNode(true)));
});
// Moving this device's progress from older versions into this one (once): keep a copy of the first
// syllabus's progress before the GitHub copy is loaded (learning progress no longer goes to the public me.json).
if (!store.get("migrated", 0) && store.get("legacyMe", null) == null) store.set("legacyMe", { learn: store.get("me", null)?.learn ?? {} });
loadCourse().then((c) => migrate(store, store.get("legacyMe", null), new Set(c.specs.keys()), localToday())).catch(() => { /* next launch */ });
const meReady = sync.load();
window.addEventListener("hashchange", route);
route();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) keepFresh();
