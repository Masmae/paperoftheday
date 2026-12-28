// Paper of the Day — reads data/index.json and data/<date>.json (built daily by GitHub Actions).
import {
  h, fmtDate, fmtShort, fmtMonthShort, localToday, authorLine, getJSON, masthead, trackHistory, restoreScroll, loading,
  gearLink, backButton, icon, store,
} from "./js/dom.js";
import { mathText } from "./js/math.js";
import { dayInk, issueNumbers, seedOf } from "./js/look.js";
import { stripPlot } from "./js/art.js";
import * as sync from "./js/sync.js";
import { showWatching } from "./js/watch.js";
import { showLearn } from "./js/learn.js";
import { sessionCard, clubCard, sessionPage } from "./js/session.js";
import { migrate } from "./js/course.js";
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
 * Today: a small cover (the weekday's ink and the issue number), the morning session, a journal
 * club when one is offered, and the day's paper one tap away. The full cover is on the issue's page.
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
  if (date) { try { rec = await getJSON(`data/${date}.json`); } catch { /* the session still works */ } }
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
  const paperCard = p ? h("a", { class: "card paper-card", href: `#/day/${date}` },
    h("p", { class: "k" }, `Today's paper${est ? ` · ${est.minutes} min` : ""}`),
    date < localToday() ? h("p", { class: "note" }, `No new paper yet today. This is the one from ${fmtShort(date)}.`) : null,
    h("p", { class: "chips kicker" }, kickerParts(p, null)),
    h("h2", { class: "title" }, p.title),
    p.summary?.tldr ? h("p", { class: "tldr" }, mathText(p.summary.tldr)) : p.tldr ? h("p", { class: "tldr" }, p.tldr) : null,
    h("span", { class: "link" }, "Read the paper", icon("next"))) : h("p", { class: "empty" }, "No paper yet — the first one arrives with the next daily run.");
  const also = (rec?.also ?? []).map((q, i) => h("a", { class: "item", href: `#/day/${date}/${i}` }, h("div", { class: "t" }, q.title), h("div", { class: "m" }, [q.venue, q.preprint ? "preprint" : null, q.summary ? "AI summary" : null].filter(Boolean).join(" · "))));
  wait.replaceWith(...[sessionCard(ctx, date), clubCard(ctx), paperCard, also.length ? [h("h2", { class: "section-title" }, "Other picks"), ...also] : null].flat().filter(Boolean));
}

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
const TITLES = { watching: "Watching", learn: "Learn", library: "Library", settings: "Settings", session: "Morning session" };
// Each section wears its own accent (see DESIGN.md): the day's ink, Figure teal, or Stain eosin.
const sectionOf = (page, sub) => (page === "day" && /^\d$/.test(sub ?? "") ? "also" : page === "day" || !page ? "today" : page);
// Old addresses (shared links, bookmarks) still work.
const ARCHIVE = { "": "picks", all: "all", summary: "summary", classic: "classic", saved: "saved" };

async function route() {
  const [, page = "", arg, sub] = (location.hash || "#/").split("/");
  if (page === "saved") return location.replace("#/library/saved");
  if (page === "archive") return location.replace(`#/library/${ARCHIVE[arg ?? ""] ?? "all"}`);
  trackHistory();
  const id = ++nav;
  const ctx = { view, sync, meReady, alive: () => id === nav };
  const tab = page === "day" ? (index?.days[0]?.date === arg && sub == null ? "today" : "library") : page === "session" ? "today" : page || "today";
  document.querySelectorAll(".tabs a").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  document.title = TITLES[page] ? `${TITLES[page]} · ${SITE}` : SITE;
  document.body.dataset.section = page === "watching" && arg === "paper" ? "also" : page === "session" ? "learn" : sectionOf(page, sub);
  setInk(localToday());
  view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
  window.scrollTo(0, 0);
  const done = page === "watching" ? showWatching(ctx, arg, sub)
    : page === "learn" ? showLearn(ctx, arg, sub)
      : page === "settings" ? showSettings(ctx)
        : page === "library" ? showLibrary(ctx, arg ?? "", loadIndex)
          : page === "day" && arg ? showDay(ctx, arg, /^\d$/.test(sub ?? "") ? Number(sub) : null, true)
            : page === "session" ? sessionPage(ctx, arg, sub)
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
// Moving this device's old course progress into the new one (once): keep a copy of the old
// progress before the GitHub copy is loaded (learning progress no longer goes to the public me.json).
if (!store.get("migrated", 0) && store.get("legacyMe", null) == null) store.set("legacyMe", { learn: store.get("me", null)?.learn ?? {} });
getJSON("learn/manifest.json").then((manifest) => migrate(store, store.get("legacyMe", null), manifest, localToday())).catch(() => { /* next launch */ });
const meReady = sync.load();
window.addEventListener("hashchange", route);
route();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) keepFresh();
