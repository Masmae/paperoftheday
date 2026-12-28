// The paper reader, shared by Today, any day's papers and Watching (Figure world, see DESIGN.md).
// One flowing article: the takeaway, the strongest evidence and its main limitation, then the AI
// summary in order (question, approach, findings, significance), the key figure, the lessons that
// explain it, and folds for the evidence in detail and the abstract. Save, Listen (summary, full
// paper where its licence allows, abstract) and capture an idea sit under the lead. Without an AI
// summary the abstract leads. Reading state and notes stay in this browser.
import {
  h, icon, announce, copyText, toast, download, isSaved, toggleSaved, saveLabel, store, getJSON,
  readingOf, markOpened, setReading, notesOf, setNotes, isRevisit,
} from "./dom.js";
import { speech, speak, stopSpeaking, pause, resume, skip, setRate, rate, RATES, onSpeech, nowPlaying } from "./speech.js";
import { addIdea, ideaFrom } from "./progress.js";
import { readingEstimate, summaryParts } from "./text.js";
import { topicTags, paperConcepts, matchLessons, paperText } from "./topics.js";
import { citation, bibtex, ris, citeKey } from "./cite.js";
import { loadCourse, loadClub } from "./coursedata.js";
import { unitNumber, TRACKS } from "./curriculum.js";
import { mathText as m, speakable } from "./math.js";

const paperLink = (p) => (p.doi ? `https://doi.org/${p.doi}` : p.url);
const SOURCE = (sm) => (sm.source === "abstract only" ? "from the abstract" : `from the ${sm.source}`);
const EVIDENCE = [["data", "Data and scale"], ["comparator", "Compared with"], ["validation", "Validation"], ["metric", "Main metric"], ["implication", "In practice"], ["limitation", "Biggest limitation"]];

/** Briefly shows `msg` on a button (and tells screen readers). */
export function flash(btn, msg) {
  const was = [...btn.childNodes];
  btn.textContent = msg; announce(msg);
  setTimeout(() => { if (btn.isConnected) btn.replaceChildren(...was); }, 2000);
}

/** One lettered panel of the summary, like a panel of a figure. */
const panel = (cls, title, ...body) => h("section", { class: `panel ${cls}`.trim() }, title ? h("h3", {}, title) : null, ...body);

/**
 * The reader for one paper. `p` is the paper (title, authors, venue, abstract, summary, figure,
 * tags…); `o` gives its context:
 *   href          this page (#/day/… or #/watching/paper/…), the key for reading state and notes
 *   saveEntry     what Save stores
 *   shareUrl      the app link to share
 *   tldr, why     the curator's lines (Paper of the Day without a summary)
 *   noSummary     why there's no AI summary (shown quietly), or a control to write one (Node)
 *   others        [{ title, href, meta }] and othersTitle: more papers to read
 *   tail          nodes after everything (Learn card, day navigation, how it was picked)
 */
export function readerView(ctx, p, o) {
  const sm = p.summary ?? null;
  const meta = { title: p.title, venue: p.venue, date: o.date ?? p.date ?? null };
  markOpened(o.href, meta);
  const est = readingEstimate(p);

  // ---- status line: what you're reading and for how long; a quiet note when there's no summary
  const state = readingOf(o.href);
  const resume = !isRevisit() && state?.state === "reading" && (state.pos ?? 0) > 0.12
    ? h("button", { class: "link resume", onclick: () => scrollTo({ top: state.pos * (document.documentElement.scrollHeight - innerHeight), behavior: "smooth" }) }, "Continue where you left off", icon("down"))
    : null;
  const status = h("p", { class: "src-line" },
    h("span", { class: "k" }, sm ? "AI summary" : "Authors' abstract"),
    h("span", {}, [sm ? SOURCE(sm) : null, est ? `${est.minutes} min read` : null].filter(Boolean).join(" · ")),
    !sm && typeof o.noSummary === "string" ? h("span", { class: "why-none" }, o.noSummary) : null);

  // ---- actions: open the paper, save, listen, capture an idea; the rest in More
  const saveBtn = h("button", { class: "btn", "aria-pressed": String(isSaved(p.url)), onclick: () => {
    const on = toggleSaved({ ...o.saveEntry, url: p.url, title: p.title, venue: p.venue, date: o.date ?? p.date, href: o.href });
    saveBtn.setAttribute("aria-pressed", String(on));
    saveBtn.replaceChildren(...saveLabel(on));
    if (on && !store.get("savedHint", false)) { store.set("savedHint", true); toast("Saved in this browser. Find it in Library → Saved."); }
    else announce(on ? "Saved. It's in Library, under Saved." : "Removed from Saved.");
  } }, saveLabel(isSaved(p.url)));
  const readLabel = (on) => (on ? [icon("check"), "Read"] : ["Mark read"]);
  const readBtns = [];
  const setRead = (on) => {
    setReading(o.href, on ? { state: "read", readAt: new Date().toISOString() } : { state: "opened", readAt: null });
    for (const b of readBtns) { b.setAttribute("aria-pressed", String(on)); b.replaceChildren(...readLabel(on)); }
    toast(on ? "Marked read. Tap again to undo." : "Not marked read any more.");
  };
  const readBtn = () => {
    const on = readingOf(o.href)?.state === "read";
    const b = h("button", { class: "btn", "aria-pressed": String(on), onclick: () => setRead(readingOf(o.href)?.state !== "read") }, readLabel(on));
    readBtns.push(b);
    return b;
  };
  const notes = notesBox(o.href, meta);
  const listen = listenPanel(p, sm, o.fulltext ?? null);
  const listenBtn = speech ? h("button", { class: "btn", "aria-expanded": "false", onclick: () => {
    const open = listen.hidden;
    listen.hidden = !open;
    listenBtn.setAttribute("aria-expanded", String(open));
    if (open) listen.querySelector("button")?.focus();
  } }, icon("headphones"), "Listen") : null;
  try { if (listenBtn && sessionStorage.getItem("potd.listen") === o.href) { sessionStorage.removeItem("potd.listen"); listen.hidden = false; listenBtn.setAttribute("aria-expanded", "true"); } } catch { /* private mode */ }
  const ideaBtn = h("button", { class: "btn", onclick: () => captureIdea(p, o.href, ideaBtn) }, icon("bulb"), "Idea");
  const actions = h("div", { class: "actions top" },
    h("a", { class: "btn primary", href: p.url, target: "_blank", rel: "noopener noreferrer" }, "Read the paper", icon("out")),
    saveBtn, listenBtn, ideaBtn);

  // ---- the article: takeaway, strongest result and its limitation, then the summary in order
  const result = sm?.result ?? sm?.findings?.[0];
  const caveat = sm?.evidence?.limitation ?? sm?.limitations;
  const lead = sm ? [
    panel("lead", "Takeaway", h("p", { class: "tldr", "data-hl": "" }, m(sm.tldr))),
    result ? panel("result", "Strongest evidence", h("p", { "data-hl": "" }, m(result)), caveat ? h("p", { class: "caveat", "data-hl": "" }, h("b", {}, "Main limitation. "), m(caveat)) : null) : null,
  ] : [
    o.tldr ? panel("lead", null, h("p", { class: "tldr", "data-hl": "" }, o.tldr)) : null,
    h("h3", { class: "section-title first" }, "Abstract"),
    h("p", { class: "abstract", "data-hl": "" }, p.abstract ? m(p.abstract) : "No abstract available."),
    o.why ? panel("why", "Why it matters", h("p", { "data-hl": "" }, o.why)) : null,
    o.noSummary instanceof Node ? o.noSummary : null,
  ];
  const article = sm ? h("div", { class: "summary-flow" },
    sm.background ? panel("", "The question", h("p", { "data-hl": "" }, m(sm.background))) : null,
    sm.approach ? panel("", "What they did", h("p", { "data-hl": "" }, m(sm.approach))) : null,
    sm.findings?.length ? panel("", "What they found", h("ul", { "data-hl": "" }, sm.findings.map((f) => h("li", {}, m(f))))) : null,
    (sm.why || o.why) ? panel("why", "Why it matters", h("p", { "data-hl": "" }, m(o.why || sm.why))) : null,
    sm.limitations && sm.limitations !== caveat ? panel("", "Limitations", h("p", { "data-hl": "" }, m(sm.limitations))) : null) : null;

  const evidence = sm?.evidence && EVIDENCE.some(([k]) => sm.evidence[k])
    ? h("details", { class: "fold evidence" }, h("summary", {}, "The evidence in detail", h("span", { class: "hint" }, "data, comparison, validation, a critical question")),
      h("dl", { "data-hl": "" }, EVIDENCE.filter(([k]) => sm.evidence[k]).map(([k, label]) => [h("dt", {}, label), h("dd", {}, m(sm.evidence[k]))])),
      challenge(p, o.href))
    : null;
  const abstractFold = sm ? h("details", { class: "fold" }, h("summary", {}, "Authors' abstract"), h("p", { class: "abstract", "data-hl": "" }, m(p.abstract))) : null;

  const tags = topicTags(p);
  const tagRow = tags.length ? h("div", { class: "chips topics" }, h("span", { class: "chips-label" }, "Topics"),
    tags.map((t) => h("a", { class: "chip", href: `#/learn/concept/${t.id}` }, t.label))) : null;

  // ---- secondary tools: share and cite
  const shareText = [sm?.tldr ?? o.tldr, `Paper: ${paperLink(p)}`].filter(Boolean).join("\n\n");
  const shareBtn = navigator.share
    ? h("button", { class: "btn", onclick: () => navigator.share({ title: p.title, text: shareText, url: o.shareUrl }).catch(() => {}) }, "Share")
    : h("button", { class: "btn", onclick: async () => flash(shareBtn, await copyText(`${p.title}\n${shareText}\n\n${o.shareUrl}`) ? "Link copied" : "Couldn't copy") }, "Copy link");
  const citeBtn = h("button", { class: "btn", onclick: async () => flash(citeBtn, await copyText(citation(p)) ? "Citation copied" : "Couldn't copy") }, "Copy citation");
  const tools = h("details", { class: "fold tools" }, h("summary", {}, "Share and cite"),
    h("div", { class: "actions" }, shareBtn, citeBtn,
      h("button", { class: "btn", onclick: () => { download(`${citeKey(p)}.bib`, bibtex(p), "application/x-bibtex"); announce("BibTeX downloaded."); } }, "BibTeX"),
      h("button", { class: "btn", onclick: () => { download(`${citeKey(p)}.ris`, ris(p), "application/x-research-info-systems"); announce("RIS downloaded."); } }, "RIS")));

  const others = o.others?.length ? [h("h3", { class: "section-title" }, o.othersTitle),
    o.others.map((x) => h("a", { class: "item", href: x.href }, h("div", { class: "t" }, x.title), h("div", { class: "m" }, x.meta)))] : null;

  const done = h("div", { class: "done-row" }, h("p", { class: "note" }, "Finished with this paper?"), readBtn());

  const root = [
    o.head ?? null,
    status, resume,
    lead,
    actions, listen,
    article,
    p.figure ? keyFigure(p.figure) : null,
    understand(ctx, p, o.href),
    evidence, abstractFold, tagRow,
    notes.el,
    done,
    tools,
    others,
    ...(o.tail ?? []),
  ];
  trackReading(o.href, status);
  queueMicrotask(() => { const box = status.parentNode; if (box) enableHighlights(box, o.href, meta, notes.redraw); });
  return root;
}

/** One tap: the paper's takeaway as an idea in the Notebook, linked back here (edit it there). */
function captureIdea(p, href, btn) {
  const text = p.summary?.tldr ? `${p.summary.tldr}` : p.title;
  if (!ideaFrom(href, text)) addIdea({ text, from: { kind: "paper", href, title: p.title } });
  flash(btn, "In your Notebook");
  toast("Saved to your Notebook. Add what it makes you think of there.");
}

/**
 * Listen: the AI summary, the full paper (only openly licensed text, from data/fulltext/), or the
 * authors' abstract, read by this device's voice, with pause, skip and speed.
 */
function listenPanel(p, sm, fulltextPath) {
  const box = h("section", { class: "listen-panel", hidden: true, "aria-label": "Listen" });
  if (!speech) return box;
  let full = undefined;            // undefined: not checked; null: not available
  const choices = h("div", { class: "listen-choices", role: "group", "aria-label": "What to listen to" });
  const player = h("div", { class: "player" });
  const note = h("p", { class: "note" });
  const parts = {
    summary: () => [p.title + ".", ...summaryParts(sm).map(speakable)],
    abstract: () => [p.title + ".", "Abstract.", speakable(p.abstract)],
    full: () => [p.title + ".", ...full.sections.flatMap((s) => [s.heading ? `${s.heading}.` : "", speakable(s.text)])],
  };
  const LABEL = { summary: "Summary", full: "Full paper", abstract: "Abstract" };
  const drawChoices = () => choices.replaceChildren(
    sm ? h("button", { class: "btn", onclick: () => speak(parts.summary(), { kind: "summary", title: p.title }) }, "Summary") : null,
    h("button", { class: "btn", disabled: full === null, onclick: async () => {
      if (full === undefined) await loadFull();
      if (full) speak(parts.full(), { kind: "full", title: p.title });
    } }, "Full paper"),
    p.abstract ? h("button", { class: "btn", onclick: () => speak(parts.abstract(), { kind: "abstract", title: p.title }) }, "Abstract") : null);
  const loadFull = async () => {
    if (!fulltextPath) { full = null; note.textContent = "Full paper: not available here. Only the summary and the abstract can be read aloud."; drawChoices(); return; }
    try { const f = await getJSON(fulltextPath); full = f.status === "ok" && f.sections?.length ? f : null; } catch { full = null; }
    note.replaceChildren(...(full ? ["Full paper: ", full.source, " under ", full.license.url ? h("a", { href: full.license.url, target: "_blank", rel: "noopener noreferrer" }, full.license.name) : full.license.name, ". Figures, tables and formulas are skipped."]
      : ["Full paper: only openly licensed full text can be read aloud, and this paper has none. The summary and the abstract can."]));
    drawChoices();
  };
  const drawPlayer = (st) => {
    if (!st || st.title !== p.title) { player.replaceChildren(); return; }
    const pct = Math.round((100 * st.i) / Math.max(1, st.sentences.length - 1));
    const bar = h("span", { class: "player-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct), "aria-label": "Position" }, h("i", {}));
    bar.firstChild.style.width = `${pct}%`;
    const r = rate();
    player.replaceChildren(
      h("p", { class: "player-now" }, h("b", {}, LABEL[st.kind] ?? "Listening"), ` · sentence ${st.i + 1} of ${st.sentences.length}`), bar,
      h("div", { class: "player-controls" },
        h("button", { class: "icon-btn", "aria-label": "Back 5 sentences", onclick: () => skip(-5) }, icon("rewind")),
        st.playing ? h("button", { class: "icon-btn big", "aria-label": "Pause", onclick: pause }, icon("pause")) : h("button", { class: "icon-btn big", "aria-label": "Play", onclick: resume }, icon("play")),
        h("button", { class: "icon-btn", "aria-label": "Ahead 5 sentences", onclick: () => skip(5) }, icon("forward")),
        h("button", { class: "btn speed", "aria-label": `Speed ${r} times; tap to change`, onclick: () => setRate(RATES[(RATES.indexOf(r) + 1) % RATES.length] ?? 1) }, `${r}×`),
        h("button", { class: "icon-btn", "aria-label": "Stop", onclick: stopSpeaking }, icon("stop"))));
  };
  const off = onSpeech((st) => { if (!box.isConnected) { off(); return; } drawPlayer(st); });
  drawChoices();
  if (fulltextPath) loadFull(); else { full = null; drawChoices(); }
  box.append(h("p", { class: "q-label" }, "Listen"), choices, note, player);
  drawPlayer(nowPlaying());
  return box;
}

/** Scrolling well into a paper marks it "reading" and remembers how far you got (for Continue). */
function trackReading(href, anchor) {
  let t = 0;
  const onScroll = () => {
    if (!anchor.isConnected) { removeEventListener("scroll", onScroll); return; }
    clearTimeout(t);
    t = setTimeout(() => {
      if (!anchor.isConnected) return;
      const max = document.documentElement.scrollHeight - innerHeight;
      if (max <= 0) return;
      const pos = Math.min(1, Math.round((scrollY / max) * 100) / 100);
      const cur = readingOf(href);
      setReading(href, { pos, ...(cur?.state === "opened" && pos > 0.3 ? { state: "reading" } : {}) });
    }, 600);
  };
  addEventListener("scroll", onScroll, { passive: true });
}

// ---------------------------------------------------------------- the key figure

/** The key figure: the image (tap to zoom) with its caption, credit and licence; or a link when it can't be shown. */
function keyFigure(f) {
  const credit = h("p", { class: "credit" }, f.credit ?? f.source,
    f.license?.url && !String(f.credit ?? "").includes(f.license.name) ? [" · ", h("a", { href: f.license.url, target: "_blank", rel: "noopener noreferrer" }, f.license.name)] : null,
    f.license?.url && String(f.credit ?? "").includes(f.license.name) ? [" · ", h("a", { href: f.license.url, target: "_blank", rel: "noopener noreferrer" }, "licence")] : null);
  const open = h("a", { class: "link", href: f.link, target: "_blank", rel: "noopener noreferrer" }, `${f.label} in the paper`, icon("out"));
  const caption = h("figcaption", {}, h("p", { class: "fig-title" }, h("b", {}, `${f.label}. `), f.title ?? ""),
    f.caption ? h("details", { class: "fig-cap" }, h("summary", {}, "Caption"), h("p", {}, f.caption)) : null,
    f.why ? h("p", { class: "fig-why" }, h("b", {}, "What to look at. "), f.why) : null);
  const linkOnly = () => h("div", { class: "fig-link" }, h("p", { class: "note" }, f.embed ? "The image couldn't load." : "This figure's licence doesn't allow showing it here."), open);
  let media;
  if (f.embed && f.image) {
    const img = h("img", { src: f.image, alt: `${f.label}${f.title ? `: ${f.title}` : ""}`, loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
    media = h("button", { class: "fig-zoom", "aria-label": `Zoom into ${f.label}`, onclick: () => zoom(f) }, img);
    img.addEventListener("error", () => media.replaceWith(linkOnly()), { once: true });
  } else media = linkOnly();
  return h("figure", { class: "key-figure", "aria-labelledby": "fig-h" },
    h("div", { class: "panel-head" }, h("h3", { id: "fig-h" }, "Key figure"), h("span", { class: "src" }, f.source)),
    media, caption, h("div", { class: "fig-foot" }, credit, f.embed ? open : null));
}

/** Full-screen view of a figure: scroll and pinch to look closer. */
function zoom(f) {
  const close = () => { dlg.close(); dlg.remove(); };
  const img = h("img", { src: f.image, alt: f.label, referrerpolicy: "no-referrer" });
  const fit = h("button", { class: "btn", "aria-pressed": "false", onclick: () => {
    const big = dlg.classList.toggle("actual");
    fit.setAttribute("aria-pressed", String(big));
    fit.textContent = big ? "Fit to screen" : "Actual size";
  } }, "Actual size");
  const dlg = h("dialog", { class: "zoom", "aria-label": f.label },
    h("div", { class: "zoom-bar" }, h("b", {}, f.label), fit, h("button", { class: "btn primary", onclick: close }, "Close")),
    h("div", { class: "zoom-img" }, img));
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  dlg.showModal();
}

// ---------------------------------------------------------------- understand this paper

/** One or two concepts the paper assumes, each with a plain definition and the lesson that teaches it. */
function understand(ctx, p, href) {
  const box = h("section", { class: "card understand", "aria-labelledby": "und-h" });
  (async () => {
    let course;
    try { course = await loadCourse(); } catch { return; }
    if (!box.isConnected && !box.parentNode) return;
    const cur = course.curriculum;
    const concepts = paperConcepts(p, cur);
    if (!concepts.length) return;
    const shown = new Set(concepts.map((c) => c.lesson?.id).filter(Boolean));
    // Days from December 2026 name lessons of that course (now Methods notes): each maps to its syllabus lesson.
    const named = (p.lessons ?? []).map((id) => (course.specs.has(id) ? id : course.links.methods?.[id]?.lessons?.[0])).filter((id) => course.specs.has(id));
    const related = (named.length ? [...new Set(named)].map((id) => course.specs.get(id)) : matchLessons(paperText(p), cur).map((l) => course.specs.get(l.id)))
      .filter((l) => l && !shown.has(l.id)).slice(0, 1);
    const lessonLink = (l, concept) => {
      const spec = course.specs.get(l.id), ready = course.written.lessons.has(l.id);
      return h("a", { class: "hook-row", href: `#/learn/lesson/${l.id}` },
        h("span", { class: "k" }, `${TRACKS[spec?.track] ?? ""} · Unit ${unitNumber(cur, spec?.unit.id) ?? ""} · ${ready ? "ready" : "planned"}`), h("span", { class: "t" }, m(spec?.title ?? l.title)), h("span", { class: "m" }, icon("next")));
    };
    box.replaceChildren(
      h("h3", { class: "hook-head", id: "und-h" }, "Understand this paper"),
      h("p", { class: "note" }, "It assumes you know:"),
      ...concepts.map((c) => h("div", { class: "concept" },
        h("p", {}, h("b", {}, c.term[0].toUpperCase() + c.term.slice(1)), " ", m(c.definition)),
        c.lesson ? lessonLink(c.lesson, c) : null)),
      ...related.map((l) => [h("p", { class: "note also" }, "Also relevant"), lessonLink(l, null)]).flat());
    box.dataset.filled = "1";
  })();
  return box;
}

// ---------------------------------------------------------------- the evidence challenge

/**
 * A critical question beside the evidence: think first, then reveal. Questions written for this
 * paper's (archived) journal club when there is one; otherwise the paper's own strongest result against its
 * validation and biggest limitation, from the summary (nothing invented).
 */
function challenge(p, href) {
  const box = h("section", { class: "challenge", "aria-labelledby": "ch-h" });
  const sm = p.summary, ev = sm.evidence ?? {};
  const draw = (qs) => {
    const items = qs.map((q, i) => {
      const out = h("div", { class: "explain", hidden: true }, h("p", { class: "verdict" }, m(q.answer)), h("p", {}, m(q.explanation)));
      const btn = h("button", { class: "btn", onclick: () => { out.hidden = false; btn.remove(); store.set("challengeSeen", { ...store.get("challengeSeen", {}), [`${href}#${i}`]: new Date().toISOString().slice(0, 10) }); } }, "I've thought about it: reveal");
      return h("div", { class: "ch-q" }, h("p", { class: "qtext" }, m(q.question)), btn, out);
    });
    box.replaceChildren(h("h4", { class: "hook-head", id: "ch-h" }, "A critical question"), h("p", { class: "note" }, "Think first, then reveal."), ...items);
  };
  const generic = [{
    question: `The strongest result: “${sm.result ?? sm.findings?.[0] ?? sm.tldr}” What would you need to know before trusting it beyond this study?`,
    answer: "Look at how it was validated and what limits it.",
    explanation: [ev.validation ? `Validation: ${ev.validation}` : null, ev.comparator ? `Compared with: ${ev.comparator}` : null, ev.limitation ?? sm.limitations ? `Biggest limitation: ${ev.limitation ?? sm.limitations}` : null]
      .filter(Boolean).map((x) => x.replace(/[.\s]+$/, ".")).join(" ") || "The summary doesn't report the validation; read the methods.",
  }];
  draw(generic);
  loadCourse().then(async (c) => {
    const id = Object.entries(c.index.clubs ?? {}).find(([, x]) => x.paperHref === href)?.[0];
    const club = id ? await loadClub(id) : null;
    if (club?.challenge?.length && box.isConnected) draw(club.challenge);
  }).catch(() => {});
  return box;
}

// ---------------------------------------------------------------- notes and highlights

/** "Your notes": a one-line takeaway and the passages you highlighted (this browser only). */
export function notesBox(href, meta) {
  const input = h("input", { class: "field", id: `take-${Math.abs(hash(href))}`, maxlength: "280", placeholder: "In one line: what will you remember?", autocomplete: "off", enterkeyhint: "done" });
  input.value = notesOf(href)?.takeaway ?? "";
  let t = 0;
  const saved = h("span", { class: "saved-mark", "aria-live": "polite" });
  input.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => { setNotes(href, meta, (n) => { n.takeaway = input.value.trim(); }); saved.textContent = "Saved"; setTimeout(() => (saved.textContent = ""), 1500); }, 400);
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  const list = h("ul", { class: "highlights" });
  const redraw = () => {
    const hs = notesOf(href)?.highlights ?? [];
    list.replaceChildren(...hs.map((x) => h("li", {}, h("q", {}, x.text),
      h("button", { class: "link", "aria-label": "Remove this highlight", onclick: () => {
        setNotes(href, meta, (n) => { n.highlights = n.highlights.filter((y) => y.text !== x.text); });
        document.querySelectorAll("mark.hl").forEach((m) => { if (m.textContent === x.text) m.replaceWith(document.createTextNode(m.textContent)); });
        redraw(); announce("Highlight removed.");
      } }, "Remove"))));
    hint.hidden = hs.length > 0;
  };
  const hint = h("p", { class: "note" }, "Select a passage in the summary or abstract, then tap Highlight to keep it here.");
  const el = h("section", { class: "notes", "aria-labelledby": "notes-h" },
    h("h3", { class: "section-title", id: "notes-h" }, "Your notes"),
    h("label", { class: "label", for: input.id }, "Your takeaway ", saved),
    input, list, hint,
    h("p", { class: "note private" }, "Notes stay in this browser. Back them up in Settings → Data and backup."));
  redraw();
  return { el, redraw, focusTakeaway: () => { input.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); input.focus({ preventScroll: true }); } };
}
const hash = (s) => { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) | 0; return x; };

/** Wraps each saved highlight's text in <mark> where it appears inside one text node of `root`'s [data-hl] blocks. */
export function applyHighlights(root, texts) {
  for (const text of texts) {
    if ([...root.querySelectorAll("mark.hl")].some((m) => m.textContent === text)) continue;
    for (const block of root.querySelectorAll("[data-hl]")) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let node, done = false;
      while ((node = walker.nextNode())) {
        const i = node.data.indexOf(text);
        if (i < 0 || node.parentElement.closest("mark, .math")) continue;
        const mid = node.splitText(i);
        mid.splitText(text.length);
        mid.replaceWith(h("mark", { class: "hl" }, text));
        done = true;
        break;
      }
      if (done) break;
    }
  }
}

// One floating Highlight button for the whole app; the page that enabled it decides where notes go.
let hlTarget = null, hlText = "", hlButton = null;
function hlBtn() {
  if (hlButton) return hlButton;
  hlButton = h("button", { class: "hl-btn", hidden: true, onpointerdown: (e) => e.preventDefault(), onclick: () => {
    if (!hlTarget || !hlText) return;
    const { href, meta, onChange, root } = hlTarget;
    setNotes(href, meta, (n) => { if (!n.highlights.some((x) => x.text === hlText)) n.highlights.push({ text: hlText, at: new Date().toISOString() }); });
    applyHighlights(root, [hlText]);
    getSelection()?.removeAllRanges();
    hlButton.hidden = true;
    onChange?.();
    toast("Highlighted. It's in Your notes.");
  } }, "Highlight");
  document.body.append(hlButton);
  document.addEventListener("selectionchange", () => {
    const sel = getSelection();
    const text = sel && !sel.isCollapsed ? sel.toString().replace(/\s+/g, " ").trim() : "";
    const el = (n) => (n?.nodeType === 1 ? n : n?.parentElement);
    const a = el(sel?.anchorNode)?.closest("[data-hl]"), b = el(sel?.focusNode)?.closest("[data-hl]");
    const ok = hlTarget?.root.isConnected && text.length >= 3 && text.length <= 600 && a && a === b && hlTarget.root.contains(a);
    hlText = ok ? text : "";
    hlButton.hidden = !ok;
  });
  return hlButton;
}

/** Lets you highlight passages inside `root`'s [data-hl] blocks, saved to the notes of `href`. */
export function enableHighlights(root, href, meta, onChange) {
  hlBtn();
  hlTarget = { root, href, meta, onChange };
  applyHighlights(root, (notesOf(href)?.highlights ?? []).map((x) => x.text));
}
