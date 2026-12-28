// Paper of the Day — reads data/index.json and data/<date>.json (built daily by GitHub Actions).
import {
  h, fmtDate, fmtShort, fmtMonthShort, localToday, authorLine, getJSON, masthead, trackHistory, loading, announce, copyText,
  isSaved, toggleSaved, markRead, gearLink, backButton, saveLabel, icon,
} from "./js/dom.js";
import { dayInk, issueNumbers, seedOf } from "./js/look.js";
import { stripPlot } from "./js/art.js";
import * as sync from "./js/sync.js";
import { showWatching } from "./js/watch.js";
import { showLearn, learnHook } from "./js/learn.js";
import { showSettings } from "./js/settings.js";
import { showArchive } from "./js/archive.js";
import { speech, speak, stopSpeaking, isSpeaking } from "./js/speech.js";

const view = document.getElementById("view");
const SITE = "Paper of the Day";
let index = null;                   // data/index.json, once loaded
let indexLoad = null;
const loadIndex = () => (indexLoad ??= getJSON("data/index.json").then((i) => (index = i)).catch((e) => { indexLoad = null; throw e; }));

// Why a paper has no AI summary (the day file says; older days don't).
const NO_SUMMARY = {
  nofulltext: "No free full text for this paper, so there's no AI summary.",
  failed: "The AI summary couldn't be written yet: the AI service didn't answer. It's added once it's back.",
  nokey: "AI summaries are turned off for now.",
};

/** The page's own address, for sharing. */
const appLink = (date, which) => `${location.origin}${location.pathname}#/day/${date}${which === null ? "" : `/${which}`}`;
const paperLink = (p) => (p.doi ? `https://doi.org/${p.doi}` : p.url);
function citation(p, rec) {
  const names = p.authors ?? [];
  const who = names.length > 3 ? `${names.slice(0, 3).join(", ")} et al.` : names.join(", ");
  const year = p.year ?? (p.date || rec.date).slice(0, 4);
  return `${who ? `${who} ` : ""}(${year}). ${p.title.replace(/\.$/, "")}. ${p.venue}${p.preprint ? " (preprint)" : ""}. ${paperLink(p)}`;
}
/** Briefly shows `msg` on a button (and tells screen readers). */
function flash(btn, msg) {
  const was = btn.textContent;
  btn.textContent = msg; announce(msg);
  setTimeout(() => { if (btn.isConnected) btn.textContent = was; }, 2000);
}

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

/** One lettered panel of the summary, like a panel of a figure. */
const panel = (cls, title, ...body) => h("section", { class: `panel ${cls}`.trim() }, title ? h("h3", {}, title) : null, ...body);

// `which` is null for the day's pick, or the index of a runner-up ("Also worth a look").
function paperView(ctx, rec, which) {
  const p = which === null ? rec.paper : rec.also[which];
  const href = (i) => `#/day/${rec.date}${i === null ? "" : `/${i}`}`;
  const sm = p.summary;
  const tldr = sm?.tldr ?? p.tldr, why = sm?.why ?? p.why;

  const saveBtn = h("button", { class: "btn", "aria-pressed": String(isSaved(p.url)), onclick: () => {
    const on = toggleSaved({ url: p.url, title: p.title, venue: p.venue, date: rec.date, href: href(which) });
    saveBtn.setAttribute("aria-pressed", String(on));
    saveBtn.replaceChildren(...saveLabel(on));
    announce(on ? "Saved. It's in Archive, under Saved." : "Removed from Saved.");
  } }, saveLabel(isSaved(p.url)));
  const shareText = [tldr, `Paper: ${paperLink(p)}`].filter(Boolean).join("\n\n");
  const shareBtn = navigator.share
    ? h("button", { class: "btn", onclick: () => navigator.share({ title: p.title, text: shareText, url: appLink(rec.date, which) }).catch(() => {}) }, "Share")
    : h("button", { class: "btn", onclick: async () => flash(shareBtn, await copyText(`${p.title}\n${shareText}\n\n${appLink(rec.date, which)}`) ? "Link copied" : "Couldn't copy") }, "Copy link");
  const citeBtn = h("button", { class: "btn", onclick: async () => flash(citeBtn, await copyText(citation(p, rec)) ? "Citation copied" : "Couldn't copy") }, "Copy citation");

  const summaryText = sm ? [p.title + ".", sm.tldr, sm.background && "Background. " + sm.background, sm.approach && "What they did. " + sm.approach,
    sm.findings?.length && "Key findings. " + sm.findings.join(" "), sm.why && "Why it matters. " + sm.why, sm.limitations && "Limitations. " + sm.limitations] : null;
  const abstractText = [p.title + ".", "Abstract. " + p.abstract];
  const listenRow = h("div", { class: "listen" });
  const drawListen = () => {
    if (!speech) return listenRow.replaceChildren();
    if (isSpeaking()) return listenRow.replaceChildren(h("button", { class: "btn on", onclick: () => { stopSpeaking(); drawListen(); } }, icon("stop"), "Stop"));
    const play = (parts) => { speak(parts, drawListen); drawListen(); };
    listenRow.replaceChildren(...[h("span", { class: "label" }, icon("play"), "Listen:"),
      sm ? h("button", { class: "btn", onclick: () => play(summaryText) }, "AI summary") : null,
      h("button", { class: "btn", onclick: () => play(abstractText) }, "Abstract")].filter(Boolean));
  };
  drawListen();

  const others = [{ q: rec.paper, i: null }, ...(rec.also ?? []).map((q, i) => ({ q, i }))].filter(({ i }) => i !== which);
  const pos = index.days.findIndex((d) => d.date === rec.date);
  const older = index.days[pos + 1], newer = pos > 0 ? index.days[pos - 1] : null;

  return [
    // A runner-up has no cover: its title opens the page.
    which !== null ? h("div", { class: "paper-head" }, h("p", { class: "chips kicker" }, kickerParts(p, which)), h("h2", { class: "title" }, p.title), h("p", { class: "authors" }, authorLine(p))) : null,
    // TL;DR and why it matters first, then the actions, then the rest of the summary.
    sm ? panel("lead", null, h("div", { class: "panel-head" }, h("h3", { id: "sum-h" }, "AI summary"), h("span", { class: "src" }, sm.source === "abstract only" ? "from the abstract" : `from the ${sm.source}`)),
      h("p", { class: "tldr" }, sm.tldr))
      : tldr ? panel("lead", null, h("p", { class: "tldr" }, tldr)) : null,
    why ? panel("why", "Why it matters", h("p", {}, why)) : null,
    h("div", { class: "actions top" },
      h("a", { class: "btn primary", href: p.url, target: "_blank", rel: "noopener noreferrer" }, "Read the paper", icon("out")),
      saveBtn, shareBtn, citeBtn),
    listenRow,
    sm ? h("div", { class: "summary-rest", role: "group", "aria-label": "AI summary, continued" },
      sm.background ? panel("", "Background", h("p", {}, sm.background)) : null,
      sm.approach ? panel("", "What they did", h("p", {}, sm.approach)) : null,
      sm.findings?.length ? panel("", "Key findings", h("ul", {}, sm.findings.map((f) => h("li", {}, f)))) : null,
      sm.limitations ? panel("", "Limitations", h("p", {}, sm.limitations)) : null)
      : h("p", { class: "note" }, NO_SUMMARY[p.summaryStatus] ?? "There's no AI summary for this paper."),
    // With a summary the abstract is one tap away; without one it's the main text, shown in full.
    sm ? h("details", { class: "abstract-box" }, h("summary", {}, "Abstract"), h("p", { class: "abstract" }, p.abstract))
      : [h("h3", { class: "section-title" }, "Abstract"), h("p", { class: "abstract" }, p.abstract)],
    p.reasons?.length ? h("div", { class: "chips matched" }, h("span", { class: "chips-label" }, "Matched on"), p.reasons.map((r) => h("span", { class: "chip" }, r))) : null,
    others.length ? [h("h3", { class: "section-title" }, which === null ? "Also worth a look" : "More from this day"),
      others.map(({ q, i }) => h("a", { class: "item", href: href(i) }, h("div", { class: "t" }, q.title),
        h("div", { class: "m" }, [i === null ? "Paper of the Day" : null, q.venue, q.preprint ? "preprint" : null, q.summary ? "AI summary" : null].filter(Boolean).join(" · "))))] : null,
    which === null && ctx.isToday ? learnHook(ctx) : null,
    which === null && (older || newer) ? h("nav", { class: "day-nav", "aria-label": "Other days" },
      older ? h("a", { class: "btn", href: `#/day/${older.date}`, "aria-label": `Previous day, ${fmtShort(older.date)}` }, icon("back"), fmtShort(older.date)) : h("span", {}),
      newer ? h("a", { class: "btn", href: `#/day/${newer.date}`, "aria-label": `Next day, ${fmtShort(newer.date)}` }, fmtShort(newer.date), icon("next")) : null) : null,
    which !== null ? null : h("figure", { class: "pick-figure" },
      rec.candidates > 1 ? [stripPlot(rec.candidates, seedOf(rec.date)), h("div", { class: "axis", "aria-hidden": "true" }, h("span", {}, `${rec.candidates.toLocaleString()} candidates`), h("span", {}, "the pick"))] : null,
      h("figcaption", { class: "note" }, rec.pickedBy === "score" ? `Picked by relevance score from ${rec.candidates} candidates.` : `Picked by AI (${rec.pickedBy}) from ${rec.candidates} candidates.`,
        rec.filledOn ? ` This day was missed on schedule; it was picked on ${fmtShort(rec.filledOn)} from papers that were out by ${fmtShort(rec.date)}.` : "")),
  ];
}

/** "Couldn't load" with a Try again button. */
const failed = (text) => h("div", { class: "empty" }, h("p", {}, text), h("button", { class: "btn", onclick: () => route() }, "Try again"));

async function showDay(ctx, date, which = null, sub = false) {
  const isToday = !sub && which === null;
  // Today's page is top level; an older day goes back to the Archive; a runner-up to its day.
  const back = which !== null ? { href: `#/day/${date}` } : sub ? { href: "#/archive" } : null;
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
  markRead(`#/day/${date}${which === null ? "" : `/${which}`}`);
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
const TITLES = { watching: "Watching", learn: "Learn", archive: "Archive", settings: "Settings" };
// Each section wears its own accent (see DESIGN.md): the day's ink, Figure teal, or Stain eosin.
const sectionOf = (page, sub) => (page === "day" && /^\d$/.test(sub ?? "") ? "also" : page === "day" || !page ? "today" : page);

async function route() {
  const [, page = "", arg, sub] = (location.hash || "#/").split("/");
  if (page === "saved") return location.replace("#/archive/saved");      // Saved lives in the Archive now
  trackHistory();
  const id = ++nav;
  const ctx = { view, sync, meReady, alive: () => id === nav };
  document.querySelectorAll(".tabs a").forEach((a) => (a.dataset.tab === (page || "today") || (a.dataset.tab === "archive" && page === "day"))
    ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.title = TITLES[page] ? `${TITLES[page]} · ${SITE}` : SITE;
  document.body.dataset.section = sectionOf(page, sub);
  setInk(localToday());
  view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
  window.scrollTo(0, 0);
  const done = page === "watching" ? showWatching(ctx, arg)
    : page === "learn" ? showLearn(ctx, arg, sub)
      : page === "settings" ? showSettings(ctx)
        : page === "archive" ? showArchive(ctx, arg ?? "", index)
          : page === "day" && arg ? showDay(ctx, arg, /^\d$/.test(sub ?? "") ? Number(sub) : null, true)
            : showDay(ctx, null);
  // Each page draws its header at once: move focus there so screen readers start on the new page.
  if (!first) view.querySelector("h1")?.focus({ preventScroll: true });
  first = false;
  await done;
}

// Your data (watch rules, lesson progress) loads in the background; Learn waits for it, and the
// header's sync mark is refreshed when it arrives.
sync.onChange(() => {
  const fresh = masthead("x", "", sync.getStatus()).querySelector(".gear");
  document.querySelectorAll(".masthead .gear").forEach((g) => g.replaceWith(fresh.cloneNode(true)));
});
const meReady = sync.load();
window.addEventListener("hashchange", route);
route();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
