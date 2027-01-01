// Learn (Stain world): your syllabus in two tracks, Biology and AI. The first screen continues where
// you are in the track you last read, then shows the track as a book: parts, numbered chapters, and
// their lessons in reading order (js/tree.js). Units list lessons by subject; a lesson is a short chapter. Review
// is a quiet link, never a gate. Optional material: Methods notes (the December 2026 course), the
// first syllabus's archived lessons, archived reference topics, the glossary and paper topics.
// Old addresses are redirected in app.js (js/curriculum.js redirect).
import { h, kids, masthead, loading, localToday, fmtShort, icon, announce, getJSON, toast } from "./dom.js";
import { TRACKS, unitNumber } from "./curriculum.js";
import { nextLesson, buildsOn } from "./tree.js";
import { loadCourse, reloadCourse, loadChapter, loadMethod, loadReference, loadItems, loadGlossary, loadArchive, termLookup } from "./coursedata.js";
import { reviewQueue, nextDue, pickItem, PRACTICE } from "./retrieval.js";
import * as P from "./progress.js";
import { block, reviewItem, transfer, applyToWork, glossaryList, sourceList, inline, rich, choice } from "./blocks.js";
import { chapterBody, goDeeper } from "./chapter.js";
import { notesBox, enableHighlights } from "./reader.js";
import { validateChapter } from "./schema.js";
import { writeControl, loadGenerated } from "./ondemand.js";
import { feedbackCard } from "./feedback.js";
import { conceptById, topicTags, KIND_LABEL } from "./topics.js";
import { mathText as m } from "./math.js";

const TITLES = { books: "Reading list", review: "Review", glossary: "Glossary", methods: "Methods note", archive: "Earlier version", ref: "Reference topic", concept: "Concept" };

export async function showLearn(ctx, arg, sub) {
  const { view, sync } = ctx;
  const head = masthead(TITLES[arg] ?? (arg === "unit" || arg === "lesson" ? "" : "Learn"), "", sync.getStatus(), arg ? { href: "#/learn" } : null);
  const wait = loading();
  view.replaceChildren(head, wait);
  let data;
  try { data = await loadCourse(); } catch {
    if (ctx.alive()) wait.replaceWith(h("p", { class: "empty" }, "Couldn't load the course. Check your connection."));
    return;
  }
  if (!ctx.alive()) return;
  wait.remove();
  const page = { unit: unitPage, lesson: lessonPage, methods: methodsPage, archive: archivePage, ref: referencePage, review, glossary, concept: conceptPage, books: readingList }[arg];
  return page ? page(ctx, data, sub, head) : overview(ctx, data);
}

const reviewKeyArea = (data) => (k) => data.specs.get(k)?.track ?? "methods";

/** Which branches are open, kept while the app is open, so Back finds the tree as you left it. */
const openBranches = {
  get: () => { try { return new Set(JSON.parse(sessionStorage.getItem("potd.branches") ?? "[]")); } catch { return new Set(); } },
  set: (title, on) => { const s = openBranches.get(); s[on ? "add" : "delete"](title); try { sessionStorage.setItem("potd.branches", JSON.stringify([...s])); } catch { /* private mode */ } },
};

/** A lesson in a tree, or in a list of what builds on it: read, ready or planned, indented by depth. */
function treeRow(data, id, depth, read) {
  const l = data.specs.get(id), w = data.written.lessons.has(id), state = read.has(id) ? "read" : w ? "ready" : "planned";
  const a = h("a", { class: `node ${state}`, href: `#/learn/lesson/${id}` },
    h("span", { class: "node-dot", "aria-hidden": "true" }, state === "read" ? icon("check") : null),
    h("span", { class: "t" }, m(l.title), h("span", { class: "sr-only" }, `, ${state}, level ${depth + 1}`)));
  a.style.setProperty("--d", depth);
  return h("li", {}, a);
}

/** Learn's first screen: the track, one Continue, a quiet review link, then the track's parts and chapters. */
async function overview(ctx, data) {
  const { view } = ctx;
  const { tree, written } = data;
  let track = P.lastTrack();
  const seg = h("div", { class: "segmented wide", role: "group", "aria-label": "Track" });
  const body = h("div", {});
  const items = await loadItems().catch(() => ({}));
  if (!ctx.alive()) return;
  const sched = P.schedule();
  const due = reviewQueue(sched, items, reviewKeyArea(data), localToday(), PRACTICE).length;
  const nd = nextDue(sched, localToday());
  const reviewLink = due ? h("a", { class: "quiet-link", href: "#/learn/review" }, `Review ${due} idea${due === 1 ? "" : "s"} · ${Math.max(1, Math.round(due * 0.5))} min`, icon("next"))
    : nd ? h("p", { class: "quiet-link muted" }, `Next review ${nd.date === localToday() ? "today" : fmtShort(nd.date)}`) : null;

  const draw = () => {
    seg.replaceChildren(...Object.entries(TRACKS).map(([k, label]) => h("button", { class: "seg", "aria-pressed": String(track === k), onclick: () => { track = k; P.setLastTrack(k); draw(); } }, label)));
    const read = P.readSet();
    const next = data.specs.get(nextLesson(tree, track, written.lessons, read, P.lastLesson(track)));
    const areas = tree.areas.filter((a) => a.track === track), all = areas.flatMap((a) => a.nodes);
    const nWritten = all.filter((l) => written.lessons.has(l.id)).length, nRead = all.filter((l) => read.has(l.id)).length;
    const open = openBranches.get(), here = next && tree.nodes.get(next.id).area;
    const cont = next ? h("a", { class: "continue", href: `#/learn/lesson/${next.id}` },
      h("span", { class: "k" }, read.size ? `Continue ${TRACKS[track]}` : `Start ${TRACKS[track]}`),
      h("span", { class: "t" }, m(next.title)),
      h("span", { class: "m" }, `Chapter ${here.n} · ${here.title} · ${data.index.lessons[next.id]?.minutes ?? 10} min`), icon("next"))
      : h("p", { class: "note" }, nWritten ? "You've read every lesson written so far in this track." : "No lesson of this track is written yet.");
    body.replaceChildren(...kids(cont, reviewLink,
      h("p", { class: "track-blurb" }, "Read it from top to bottom like a book. Indented lessons go deeper into the one above; skip them if you like."),
      h("p", { class: "note track-count" }, `${all.length} lessons · ${nWritten} ready · ${nRead} read`),
      h("div", { class: "branches" }, areas.map((a, i) => {
        const w = a.nodes.filter((n) => written.lessons.has(n.id)).length, r = a.nodes.filter((n) => read.has(n.id)).length;
        const el = h("details", { class: "branch", open: open.has(a.title) || (!open.size && a === here) },
          h("summary", {}, h("span", { class: "n", "aria-hidden": "true" }, String(a.n)), h("span", { class: "t" }, a.title), h("span", { class: "about" }, a.about),
            h("span", { class: "m" }, [w === a.nodes.length ? `${w} lessons` : `${w} of ${a.nodes.length} ready`, r ? `${r} read` : null].filter(Boolean).join(" · ")),
            r ? progressBar(r, a.nodes.length) : null),
          h("ol", { class: "tree" }, a.nodes.map((n) => treeRow(data, n.id, n.depth, read))));
        el.addEventListener("toggle", () => openBranches.set(a.title, el.open));
        return [a.part !== areas[i - 1]?.part ? h("h2", { class: "part" }, a.part) : null, el];
      }))));
  };
  draw();
  view.append(seg, body, h("nav", { class: "learn-more", "aria-label": "More" },
    h("a", { href: "#/learn/books" }, "Reading list"), h("a", { href: "#/learn/glossary" }, "Glossary"), h("a", { href: "#/learn/review" }, "Review")));
}

/** A thin bar: read out of total. */
function progressBar(n, total) {
  const bar = h("span", { class: "unit-bar", role: "img", "aria-label": `${n} of ${total} read` }, h("i", {}));
  bar.firstChild.style.width = `${Math.round((100 * n) / Math.max(1, total))}%`;
  return bar;
}

/** A unit: its lessons in order, the advanced lessons added to it, + Add 3 advanced lessons, and its reading. */
async function unitPage(ctx, data, unitId, head) {
  const { view, sync } = ctx;
  const t = data.curriculum.tracks.find((x) => x.units.some((u) => u.id === unitId));
  const u = t?.units.find((x) => x.id === unitId);
  if (!u) { view.append(h("p", { class: "empty" }, "There's no such unit.")); return; }
  head.querySelector("h1").textContent = u.title;
  head.append(h("p", { class: "date" }, `${TRACKS[t.id]} · Unit ${unitNumber(data.curriculum, u.id)}`));
  const read = P.readSet();
  const row = (l) => {
    const w = data.written.lessons.has(l.id);
    return h("a", { class: "item lesson-row" + (w ? "" : " coming"), href: `#/learn/lesson/${l.id}` },
      h("div", { class: "t" }, read.has(l.id) ? h("span", { class: "done" }, icon("check"), h("span", { class: "sr-only" }, "Read: ")) : null, m(l.title)),
      h("div", { class: "m" }, [w ? `${data.index.lessons[l.id]?.minutes ?? 10} min` : "planned", l.added ? "new in this edition" : null].filter(Boolean).join(" · ")));
  };
  const core = u.lessons.filter((l) => !l.extra), extra = u.lessons.filter((l) => l.extra);
  const adv = h("div", { class: "advanced" });
  view.append(...kids(
    h("div", { class: "lesson-list" }, core.map(row)),
    extra.length ? [h("h2", { class: "section-title" }, "Advanced"), h("div", { class: "lesson-list" }, extra.map(row))] : null,
    adv,
    u.resources?.length ? [h("h2", { class: "section-title" }, "Reading for this unit"), sourceList(u.resources)] : null));
  advanced(ctx, data, u, adv);
}

/** + Add 3 advanced lessons: proposals written on GitHub, shown before anything is added. */
async function advanced(ctx, data, u, box) {
  const { sync } = ctx;
  const path = `data/learn/proposals/${u.id}.json`;
  const have = new Set(u.lessons.map((l) => l.title.toLowerCase()));
  const start = () => box.replaceChildren(h("h2", { class: "section-title" }, "Go further"),
    h("p", { class: "note" }, "Three advanced lessons that build on this unit without repeating it. You see their titles first and choose which to add; each is written when you open it."),
    writeControl(sync, { kind: "outline", id: u.id, path, label: "+ Add 3 advanced lessons", done: (f, since) => !!f && (f.at ?? 0) >= since - 60_000, onReady: (f) => { if (box.isConnected) show(f); } }));
  const show = (f) => {
    const items = (f?.items ?? []).filter((x) => !have.has(x.title.toLowerCase()));
    if (!items.length) return start();
    const picks = items.map((x) => ({ x, input: h("input", { type: "checkbox", checked: true }) }));
    const msg = h("p", { class: "note", role: "status" });
    const add = h("button", { class: "btn primary", onclick: async () => {
      const chosen = picks.filter((p) => p.input.checked).map((p) => p.x);
      if (!chosen.length) { msg.textContent = "Choose at least one."; return; }
      add.disabled = true; msg.textContent = "Adding…";
      try {
        await sync.commitJSON("data/learn/extras.json", (ex) => {
          ex.units ??= {};
          const list = (ex.units[u.id] ??= []);
          for (const c of chosen) {
            if (list.some((l) => l.title.toLowerCase() === c.title.toLowerCase())) continue;
            let n = list.length + 1;
            while (list.some((l) => l.id === `${u.id}-x${String(n).padStart(2, "0")}`)) n++;
            list.push({ id: `${u.id}-x${String(n).padStart(2, "0")}`, title: c.title, focus: c.focus, added: localToday() });
          }
          ex.at = Date.now();
        }, `Add ${chosen.length} advanced lesson${chosen.length === 1 ? "" : "s"} to ${u.id}`, { units: {} });
        toast(`Added ${chosen.length}. Open one to have it written.`);
        const fresh = await reloadCourse();
        // The site redeploys in a minute or two; until then the repo copy is shown.
        const ex = await sync.repoJSON("data/learn/extras.json").catch(() => null);
        const lessons = ex?.units?.[u.id] ?? [];
        if (!ctx.alive()) return;
        box.replaceChildren(h("h2", { class: "section-title" }, "Added"), h("div", { class: "lesson-list" }, lessons.map((l) => h("a", { class: "item lesson-row coming", href: `#/learn/lesson/${l.id}` }, h("div", { class: "t" }, m(l.title)), h("div", { class: "m" }, "advanced · open it to have it written")))));
        void fresh;
      } catch (e) { add.disabled = false; msg.textContent = `Couldn't add: ${e.message}.`; }
    } }, "Add the chosen lessons");
    box.replaceChildren(h("h2", { class: "section-title" }, "Proposed advanced lessons"),
      h("ul", { class: "ask-list proposals" }, picks.map(({ x, input }) => h("li", {}, h("label", { class: "tick" }, input, h("span", {}, h("b", {}, m(x.title)), h("span", { class: "note" }, " ", m(x.focus))))))),
      h("div", { class: "actions" }, add), msg);
  };
  if (!sync.getToken()) {
    box.replaceChildren(h("h2", { class: "section-title" }, "Go further"), h("p", { class: "note" }, "To add advanced lessons to this unit, connect GitHub in ", h("a", { href: "#/settings" }, "Settings"), "."));
    return;
  }
  const f = await loadGenerated(sync, path);
  if (!box.isConnected && !ctx.alive()) return;
  if (f?.items?.length) show(f); else start();
}

/** A lesson: the chapter when it's written; otherwise what it will cover, and Write it now. */
async function lessonPage(ctx, data, id, head) {
  const { view, sync } = ctx;
  const spec = data.specs.get(id);
  if (!spec) { view.append(h("p", { class: "empty" }, "There's no such lesson.")); return; }
  P.setLastTrack(spec.track);
  const top = () => { const el = masthead(spec.title, "", sync.getStatus(), { href: "#/learn" }); el.classList.add("lesson-head"); el.querySelector("h1").replaceChildren(m(spec.title)); return el; };
  head.replaceWith(top());
  const C = await loadChapter(id);
  if (!ctx.alive()) return;
  const chapter = data.tree.nodes.get(id).area;
  const kicker = h("p", { class: "chips kicker" }, h("a", { class: "chip venue", href: "#/learn", onclick: () => openBranches.set(chapter.title, true) }, `Chapter ${chapter.n} · ${chapter.title}`),
    C ? h("span", { class: "chip" }, `${C.minutes} min`) : h("span", { class: "chip" }, "planned"), spec.extra ? h("span", { class: "chip" }, "advanced") : null);
  const base = buildsOn(data.tree, id).map((x) => data.specs.get(x));
  const builds = base.length ? h("p", { class: "note builds-on" }, "Builds on ", base.map((l, i) => [i ? " and " : "", h("a", { href: `#/learn/lesson/${l.id}` }, m(l.title))]), ".") : null;
  const extras = optional(data, id);
  if (!C) {
    const box = h("div", { class: "write-box" });
    view.append(...kids(kicker, builds,
      h("p", { class: "label" }, "What this lesson covers"), h("p", { class: "lede" }, m(spec.focus)),
      h("p", { class: "note" }, "Not written yet. Every lesson is checked by a second AI before it appears."), box,
      extras.length ? [h("h3", { class: "section-title" }, "Meanwhile"), extras] : null, bookRefs(data, spec),
      spec.unit.resources?.length ? [h("h3", { class: "section-title" }, "Reading for this unit"), sourceList(spec.unit.resources)] : null));
    if (sync.getToken()) {
      box.append(writeControl(sync, { kind: "lesson", id, path: `data/lessons/${id}.json`, label: "Write this lesson now",
        done: (f) => !!f && f.id === id,
        onReady: (f) => { if (ctx.alive() && !validateChapter(f, { curriculum: data.curriculum }).errors.length) { view.replaceChildren(top()); showLesson(ctx, data, spec, f); } } }));
      box.append(h("p", { class: "note" }, "Writing and checking take about ten minutes on GitHub. A lesson whose errors can't be settled isn't published."));
    }
    return;
  }
  showLesson(ctx, data, spec, C, kids(kicker, builds));
}

/** The textbook chapters a lesson follows ("MBoC7 ch. 5"), with the books' full titles. */
function bookRefs(data, spec) {
  const refs = spec.books ?? spec.unit.books ?? [];
  if (!refs.length) return null;
  const all = Object.values(data.books.tracks ?? {}).flat();
  const named = refs.map((r) => { const b = all.find((x) => r === x.key || r.startsWith(`${x.key} `)); return { r, b }; });
  return [h("p", { class: "models-k" }, "Read more in your books"),
    h("p", { class: "note" }, "Chapters on the same topics. The lesson wasn't written from them."),
    h("ul", { class: "sources books" }, named.map(({ r, b }) => h("li", {}, b ? [h("a", { href: "#/learn/books" }, b.title), ` (${b.edition.split(",")[0]})`, r.includes(" ch. ") ? `, ${r.slice(r.indexOf("ch. "))}` : ""] : r)))];
}

/** The reading list: the books the syllabus follows, by track, each with the lessons that follow it. */
function readingList(ctx, data) {
  const { view } = ctx;
  const read = P.readSet();
  const row = (l) => h("a", { class: "item lesson-row" + (data.written.lessons.has(l.id) ? "" : " coming"), href: `#/learn/lesson/${l.id}` },
    h("div", { class: "t" }, read.has(l.id) ? h("span", { class: "done" }, icon("check")) : null, m(l.title)),
    h("div", { class: "m" }, [TRACKS[l.track], l.unit.title, data.written.lessons.has(l.id) ? "ready" : "planned"].join(" · ")));
  const book = (b) => h("details", { class: "fold book" },
    h("summary", {}, h("span", { class: "book-t" }, h("b", {}, b.title), h("span", { class: "note" }, `${b.authors} · ${b.edition}`)), h("span", { class: "hint" }, `${b.lessons.length} lesson${b.lessons.length === 1 ? "" : "s"}`)),
    h("p", {}, b.why, " ", h("a", { href: b.url, target: "_blank", rel: "noopener noreferrer" }, "About the book", icon("out"))),
    h("div", { class: "lesson-list" }, b.lessons.map((id) => data.specs.get(id)).filter(Boolean).map(row)));
  view.append(h("p", { class: "track-blurb" }, "The books this syllabus follows, and classics it borrows from. Each lists the lessons that go with it: a way to find more of what you liked."),
    ...Object.entries(data.books.tracks ?? {}).flatMap(([t, list]) => [h("h2", { class: "section-title" }, TRACKS[t] ?? t), ...list.map(book)]));
}

/** Optional material for a lesson: Methods notes, the earlier version, an archived reference topic. */
function optional(data, id) {
  const out = [];
  for (const [u, x] of Object.entries(data.links.methods ?? {})) if (x.lessons.includes(id) && data.written.methods.has(u))
    out.push(h("a", { class: "hook-row", href: `#/learn/methods/${u}` }, h("span", { class: "k" }, "Methods note"), h("span", { class: "t" }, m(x.title)), h("span", { class: "m" }, icon("next"))));
  for (const [r, l] of Object.entries(data.links.references ?? {})) if (l === id && data.written.references.has(r))
    out.push(h("a", { class: "hook-row", href: `#/learn/ref/${r}` }, h("span", { class: "k" }, "Reference topic (archived)"), h("span", { class: "t" }, data.index.references[r]?.title ?? r), h("span", { class: "m" }, icon("next"))));
  if (data.archived.has(id)) out.push(h("a", { class: "hook-row", href: `#/learn/archive/${id}` }, h("span", { class: "k" }, "Earlier version"), h("span", { class: "t" }, "The first edition of this lesson"), h("span", { class: "m" }, icon("next"))));
  return out;
}

async function showLesson(ctx, data, spec, C, intro = null) {
  const { view } = ctx;
  const id = C.id;
  P.opened(id);
  const href = `#/learn/lesson/${id}`, meta = { title: C.title, venue: `${TRACKS[spec.track]} · ${spec.unit.title}`, date: null, kind: "lesson" };
  const notes = notesBox(href, meta);
  const answers = P.answersFor(id);
  const body = chapterBody(C, {
    answers,
    onAnswer: (k, a, b) => {
      P.saveAnswer(id, k, { choice: a.choice });
      // A missed quiz question brings the lesson back in review tomorrow.
      if (!a.ok && /:q\d+$/.test(k)) P.reviewed(id, { id: k, kind: b.kind === "transfer" ? "transfer" : "recall" }, { ok: false });
    },
    isCaptured: (text) => !!P.ideaFrom(href, text),
    onCapture: (text) => { P.addIdea({ text, from: { kind: "lesson", href, title: C.title } }); toast("Saved to your Notebook."); },
  });
  const readBtn = () => {
    const on = !!P.chapters()[id]?.read;
    const b = h("button", { class: "btn" + (on ? "" : " primary"), "aria-pressed": String(on), onclick: () => {
      const now = !P.chapters()[id]?.read;
      P.setRead(id, now);
      b.setAttribute("aria-pressed", String(now));
      b.className = "btn" + (now ? "" : " primary");
      b.replaceChildren(...(now ? [icon("check"), "Read"] : ["Mark as read"]));
      if (now) announce("Marked read. Its review prompts start tomorrow.");
      drawNext();
    } }, on ? [icon("check"), "Read"] : "Mark as read");
    return b;
  };
  const nextBox = h("div", {});
  // Where to go from here: the next lesson in reading order, then the lessons that build on this one.
  const drawNext = () => {
    const deeper = (data.tree.nodes.get(id)?.children ?? []).slice(0, 6), read = P.readSet();
    const next = data.specs.get(nextLesson(data.tree, spec.track, data.written.lessons, read, id));
    nextBox.replaceChildren(...kids(
      next ? h("a", { class: "continue small", href: `#/learn/lesson/${next.id}` }, h("span", { class: "k" }, "Next"), h("span", { class: "t" }, m(next.title)), icon("next")) : null,
      deeper.length ? h("section", { "aria-labelledby": "from-h" }, h("h3", { class: "section-title", id: "from-h" }, "What builds on this"), h("ol", { class: "tree" }, deeper.map((x) => treeRow(data, x, 0, read)))) : null));
  };
  drawNext();
  const extras = optional(data, id);
  const lesson = h("article", { class: "lesson-body chapter" },
    // Lessons in the standard structure (scripts/lib/style.mjs) open with an introduction like any section; older ones with a lede.
    /^Background/.test(C.sections[0].heading)
      ? h("section", { class: "chap-sec", "aria-labelledby": "intro-h" }, h("h3", { class: "sec-h", id: "intro-h" }, "Introduction"), h("p", { "data-hl": "" }, inline(C.hook)))
      : h("p", { class: "lede hook", "data-hl": "" }, inline(C.hook)),
    body.sections, body.models, body.ideas, body.recap, body.quiz);
  view.append(...kids(intro, h("p", { class: "tldr question" }, m(C.question)),
    lesson,
    h("div", { class: "done-row" }, h("p", { class: "note" }, "Finished?"), readBtn()), nextBox,
    goDeeper(C, [bookRefs(data, spec), h("p", { class: "note" }, h("a", { href: `#/learn/unit/${spec.unit.id}` }, "More reading, and advanced lessons to add")), extras.length ? [h("p", { class: "models-k" }, "In this app"), extras] : null]),
    feedbackCard(ctx.sync, { id, version: C.version }),
    notes.el,
    h("p", { class: "note provenance-line" }, provenance(C.meta))));
  enableHighlights(lesson, href, meta, notes.redraw);
}
/** Who wrote and who checked a lesson, without letting an AI's reading pass for a person's. */
export function provenance(meta = {}) {
  const name = (m) => String(m ?? "").replace(/^(opencode|codex)\//, "");
  const writer = name(meta.models?.draft), checker = name((meta.review ?? meta.recheck ?? meta.critique)?.model);
  // Lessons since December 30, 2026 are written from open full texts and reviewed once as a whole.
  if (meta.review && !meta.critique) return [`Written by AI (${writer}) from the open sources listed above and general background knowledge. Another AI (${checker}) checked it once for errors${meta.review.comments?.length ? ", and those it found were corrected" : ""}. No person has reviewed it.`,
    meta.disputed ? "A reader reported a problem that isn't settled yet." : "",
    "Check the sources for anything you rely on."].filter(Boolean).join(" ");
  return [`AI-written${writer ? ` (${writer})` : ""}, AI-checked${checker ? ` (${checker})` : ""} claim by claim against its sources.`,
    meta.read?.by ? `${meta.read.by}, another AI, then read all of it${meta.edits?.length ? " and corrected errors" : ""}. No person has reviewed it.` : "Not read by a person.",
    meta.disputed ? "A reader reported a problem that isn't settled yet." : "",
    "Check the sources for anything you rely on."].filter(Boolean).join(" ");
}

/** A Methods note: a lesson of the December 2026 course on analysing data, read at your pace. */
async function methodsPage(ctx, data, id) {
  const { view } = ctx;
  const L = await loadMethod(id);
  if (!ctx.alive()) return;
  if (!L) { view.append(h("p", { class: "empty" }, "There's no such Methods note.")); return; }
  const href = `#/learn/methods/${id}`, meta = { title: L.title, venue: "Methods note", date: null, kind: "lesson" };
  const notes = notesBox(href, meta);
  const lookup = await termLookup(L.glossary);
  const answers = {};
  const blocks = (deep) => L.blocks.map((b, i) => (!!b.deep === deep ? block(b, i, { key: `${id}:m`, glossary: lookup, answers, onAnswer: (k, a) => { answers[k] = a; } }) : null)).filter(Boolean);
  const deep = blocks(true);
  const linked = (data.links.methods?.[id]?.lessons ?? []).map((x) => data.specs.get(x)).filter(Boolean);
  const done = P.finished()[id];
  const body = h("div", { class: "lesson-body" },
    h("section", { class: "block opening" }, h("p", { class: "lede" }, ...inline(L.opening.scenario)), choice(L.opening.prediction, { key: `${id}:predict`, label: "Predict first" })),
    ...blocks(false),
    deep.length ? h("details", { class: "fold deeper" }, h("summary", {}, "Go deeper", h("span", { class: "hint" }, "mechanism, data, code")), ...deep) : null,
    transfer(L.transfer, { key: `${id}:m`, onAnswer: () => {} }),
    applyToWork(L.applyToWork, { saved: !!P.ideaFrom(href, L.applyToWork.suggestedCheck), onSave: (text) => { P.addIdea({ text, tags: ["check"], from: { kind: "methods", href, title: L.title } }); toast("Saved to your Notebook."); } }),
    h("h3", { class: "section-title" }, "Glossary"), glossaryList(L.glossary),
    h("h3", { class: "section-title" }, "Sources"), sourceList(L.sources));
  const mark = h("button", { class: "btn" + (done ? "" : " primary"), "aria-pressed": String(!!done), onclick: () => { P.markFinished(id); mark.setAttribute("aria-pressed", "true"); mark.className = "btn"; mark.replaceChildren(icon("check"), "Read"); } }, done ? [icon("check"), "Read"] : "Mark as read");
  view.append(...kids(h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, "Methods note"), h("span", { class: "chip" }, `${L.minutes} min`)),
    h("h2", { class: "title" }, m(L.title)), h("p", { class: "tldr" }, m(L.question)),
    linked.length ? h("p", { class: "note" }, "Optional, for analysing data. Goes with ", linked.map((l, i) => [i ? ", " : "", h("a", { href: `#/learn/lesson/${l.id}` }, m(l.title))]), ".") : null,
    body, h("div", { class: "done-row" }, h("p", { class: "note" }, "Finished?"), mark), notes.el));
  enableHighlights(body, href, meta, notes.redraw);
}

/** A lesson of the first syllabus (before December 2026), read-only, with your notes on it. */
async function archivePage(ctx, data, id) {
  const { view } = ctx;
  const spec = data.specs.get(id);
  let L = null;
  try { L = await getJSON(`data/learn/${id}.json`); } catch { /* not written then */ }
  if (!ctx.alive()) return;
  if (!spec) { view.append(h("p", { class: "empty" }, "There's no such lesson.")); return; }
  const href = `#/learn/archive/${id}`, notes = notesBox(href, { title: spec.title, venue: "Earlier version", date: null, kind: "lesson" });
  const banner = h("div", { class: "warn archive-banner" }, h("p", {}, h("b", {}, "The first edition. "), "This lesson has been rewritten: ", h("a", { href: `#/learn/lesson/${id}` }, "read the current version"), ". Your notes on this page are kept here."));
  if (!L?.sections) { view.append(banner, h("h2", { class: "title" }, spec.title), h("p", { class: "tldr" }, spec.focus), notes.el); return; }
  view.append(banner, h("h2", { class: "title" }, L.title),
    h("div", { class: "lesson-body archived" }, h("p", { class: "tldr" }, ...inline(L.summary)), ...L.sections.flatMap((s) => [h("h3", { class: "lesson-h" }, s.heading), ...rich(s.body)])),
    notes.el);
}

/** An archived reference topic (December 2026), with the lesson it belongs to. */
async function referencePage(ctx, data, id) {
  const { view } = ctx;
  const R = await loadReference(id);
  if (!ctx.alive()) return;
  if (!R) { view.append(h("p", { class: "empty" }, "There's no such topic.")); return; }
  const lessonId = data.links.references?.[id];
  const lookup = await termLookup(R.glossary);
  view.append(...kids(h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, "Reference topic · archived")),
    h("h2", { class: "title" }, R.title), h("p", { class: "tldr" }, ...inline(R.summary)),
    lessonId ? h("p", { class: "note" }, "Belongs with ", h("a", { href: `#/learn/lesson/${lessonId}` }, m(data.specs.get(lessonId)?.title ?? lessonId)), ".") : null,
    h("div", { class: "lesson-body" }, R.blocks.map((b, i) => block(b, i, { key: id, glossary: lookup }))),
    h("h3", { class: "section-title" }, "Glossary"), glossaryList(R.glossary),
    R.sources.length ? [h("h3", { class: "section-title" }, "Sources"), sourceList(R.sources)] : null));
}

/** Review: a short round of varied prompts from lessons you've read (and the Methods notes you studied). */
async function review(ctx, data) {
  const { view } = ctx;
  const items = await loadItems().catch(() => ({}));
  if (!ctx.alive()) return;
  const box = h("div", {});
  view.append(h("p", { class: "track-blurb" }, "A few questions on what you've read, spaced out over days and weeks (1, 3, 7, 16, 35 days), each time asked a different way. Skipping costs nothing."), box);
  const area = reviewKeyArea(data);
  const label = (k, item) => data.specs.get(k)?.title ?? data.links.methods?.[item?.lesson]?.title ?? "Methods note";
  const draw = (extra = false) => {
    const sched = P.schedule(), d = localToday();
    let queue = reviewQueue(sched, items, area, d, PRACTICE);
    if (!queue.length && extra) {
      const known = Object.keys(sched).filter((s) => items[s]?.length).sort((a, b) => String(sched[a].last ?? "").localeCompare(String(sched[b].last ?? ""))).slice(0, PRACTICE);
      queue = known.map((key) => ({ skill: key, item: pickItem(sched[key], items[key]) }));
    }
    if (!queue.length) {
      const nd = nextDue(sched, d);
      box.replaceChildren(h("p", { class: "empty" }, Object.keys(sched).length ? "Nothing due. You're caught up." : "Nothing to review yet. A lesson joins review when you mark it read."),
        nd ? h("p", { class: "note" }, `Next review: ${fmtShort(nd.date)}.`) : null,
        h("div", { class: "actions" }, Object.keys(sched).length ? h("button", { class: "btn primary", onclick: () => draw(true) }, "Review anyway") : null, h("a", { class: "btn", href: "#/learn" }, "Back to Learn")));
      return;
    }
    let left = queue.length, right = 0;
    const count = h("p", { class: "note session-count", role: "status" }, `0 of ${queue.length} answered`);
    const end = h("div", {});
    box.replaceChildren(count, ...queue.map(({ skill: key, item }, i) => h("div", { class: "practice-item" },
      h("p", { class: "note skill-line" }, h("a", { href: data.specs.has(key) ? `#/learn/lesson/${key}` : `#/learn/methods/${item.lesson}` }, m(label(key, item)))),
      reviewItem(item, { label: `Question ${i + 1}`, onDone: (r) => {
        P.reviewed(key, item, r);
        right += r.ok && !r.hinted ? 1 : 0;
        count.textContent = `${queue.length - --left} of ${queue.length} answered`;
        if (left) return;
        announce(`Round done: ${right} of ${queue.length}.`);
        end.replaceChildren(h("p", { class: "result" }, `${right} of ${queue.length} without help.`),
          h("p", { class: "note" }, "Missed ones come back tomorrow, asked differently."),
          h("div", { class: "actions" }, h("a", { class: "btn primary", href: "#/learn" }, "Back to Learn"), h("button", { class: "btn", onclick: () => { draw(true); scrollTo(0, 0); } }, "Another round")));
      } }))), end);
  };
  draw();
}

/** The glossary: every term, with where it's taught. */
async function glossary(ctx) {
  const { view } = ctx;
  const terms = await loadGlossary().catch(() => []);
  if (!ctx.alive()) return;
  const input = h("input", { class: "field search", type: "search", id: "gl-q", placeholder: `Search ${terms.length} terms`, autocomplete: "off" });
  const list = h("dl", { class: "glossary big" });
  const link = (f) => f.kind === "lesson" ? `#/learn/lesson/${f.id}` : f.kind === "methods" ? `#/learn/methods/${f.id}` : f.kind === "reference" ? `#/learn/ref/${f.id}` : f.kind === "club" ? `#/day/${f.id.replace(/^club-/, "")}` : `#/learn/concept/${f.id}`;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const hits = terms.filter((t) => !q || t.term.toLowerCase().includes(q) || t.definition.toLowerCase().includes(q));
    list.replaceChildren(...hits.flatMap((t) => [h("dt", {}, t.term), h("dd", {}, ...inline(t.definition),
      h("span", { class: "from" }, t.from.map((f, i) => [i ? " · " : " ", h("a", { href: link(f) }, f.kind === "concept" ? "papers on this" : m(f.title))])))]));
    if (!hits.length) list.replaceChildren(h("p", { class: "empty" }, `No term matches “${input.value}”.`));
  };
  input.addEventListener("input", draw);
  view.append(h("label", { class: "sr-only", for: "gl-q" }, "Search the glossary"), input, list);
  draw();
}

/** A paper topic: its definition, the lessons that teach it, and papers about it. */
async function conceptPage(ctx, data, id) {
  const { view } = ctx;
  const c = conceptById(id);
  if (!c) { view.append(h("p", { class: "empty" }, "There's no such concept.")); return; }
  const re = new RegExp(c.re.source, c.re.flags);
  const lessons = [...data.specs.values()].filter((l) => re.test(`${l.title} ${l.focus ?? ""}`)).sort((a, b) => Number(!data.written.lessons.has(a.id)) - Number(!data.written.lessons.has(b.id))).slice(0, 6);
  let papers = [];
  try { papers = (await loadArchive()).filter((p) => (p.tags ?? topicTags(p).map((t) => t.id)).includes(id)).slice(0, 8); } catch { /* offline */ }
  if (!ctx.alive()) return;
  view.append(...kids(h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, KIND_LABEL[c.kind])),
    h("h2", { class: "title" }, c.label[0].toUpperCase() + c.label.slice(1)), h("p", { class: "tldr" }, c.def),
    h("h3", { class: "section-title" }, "Lessons"),
    lessons.length ? lessons.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` }, h("div", { class: "t" }, m(l.title)), h("div", { class: "m" }, `${TRACKS[l.track]} · ${data.written.lessons.has(l.id) ? "ready" : "planned"}`))) : h("p", { class: "note" }, "No lesson covers this one directly."),
    h("h3", { class: "section-title" }, "Papers"),
    papers.length ? papers.map((p) => h("a", { class: "item", href: `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}` }, h("div", { class: "t" }, p.title), h("div", { class: "m" }, [fmtShort(p.date), p.venue].join(" · ")))) : h("p", { class: "note" }, "No papers on this yet.")));
}
