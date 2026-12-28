// Learn: two tracks (Biology, AI/ML) from learn/curriculum.json. Lessons are written ahead of
// your progress by the daily run (data/learn/<id>.json). Finishing a lesson's quiz marks it
// done (saved to data/me.json, so the next lessons get written); missed and answered questions
// come back for review in short sessions on a spaced schedule (kept on this device).
import { h, store, getJSON, masthead, kids, loading, localToday, announce, icon, fmtShort, goBack } from "./dom.js";
import { specimen } from "./art.js";
import { seedOf } from "./look.js";
import { speech, speak, stopSpeaking, isSpeaking } from "./speech.js";
import { readingMinutes } from "./text.js";
import { writeControl, loadGenerated, runningSince } from "./ondemand.js";
import { reviewSession, gradeCard, SESSION } from "./srs.js";
import { conceptById, lessonsForConcept, topicTags, VOCAB, KIND_LABEL } from "./topics.js";
import { notesBox, enableHighlights } from "./reader.js";
import { splitMath, mathNode, glue, speakable } from "./math.js";

// Review days follow this device's calendar, so "tomorrow" starts at midnight, not at UTC midnight.
const today = localToday;
let base = null, curriculum = null, written = null, extrasFile = null, course = null;

async function loadAll(sync) {
  base ??= await getJSON("learn/curriculum.json");
  // Lessons added to units later ("+ Add more advanced lessons"), appended to the end of their unit.
  extrasFile = await loadGenerated(sync, "data/learn/extras.json");
  const extras = extrasFile?.units ?? {};
  curriculum = { ...base, tracks: base.tracks.map((t) => ({ ...t, units: t.units.map((u) => ({ ...u, lessons: [...u.lessons, ...(extras[u.id] ?? []).map((l) => ({ ...l, extra: true }))] })) })) };
  // Published index + lessons this device saw written on demand (before the index catches up).
  written = { ...(await getJSON("data/learn/index.json").catch(() => ({ lessons: {} }))).lessons, ...store.get("readyLessons", {}) };
  course = { base, curriculum, written, find: findLesson };
  return course;
}
let courseLoad = null;
/** The course for other pages (a paper's "Understand this paper"): { base, curriculum, written, find(id) }. */
export const loadCourse = (sync) => (course ? Promise.resolve(course) : (courseLoad ??= loadAll(sync).catch((e) => { courseLoad = null; throw e; })));

const flat = (track) => track.units.flatMap((u) => u.lessons.map((l) => ({ ...l, unit: u })));
const core = (track) => flat(track).filter((l) => !l.extra);
function findLesson(id) { for (const t of curriculum.tracks) for (const l of flat(t)) if (l.id === id) return { track: t, lesson: l }; return null; }
const doneSet = (sync, trackId) => new Set(sync.getMe().learn?.[trackId]?.done ?? []);
const srs = () => store.get("srs", {});
const lessonMinutes = (L) => readingMinutes([L.summary, ...L.sections.map((s) => s.body), ...(L.keyIdeas ?? []), L.inYourData].join(" "));
const tag = (text, cls = "") => h("span", { class: `tag ${cls}`.trim() }, text);
const label = (id) => id.toUpperCase().replace("-", "·");
/** The next lesson of a track: the first unfinished core lesson (lessons opened from papers don't move it). */
const nextOf = (sync, t) => { const done = doneSet(sync, t.id); return core(t).find((l) => !done.has(l.id)) ?? flat(t).find((l) => !done.has(l.id)) ?? null; };

export async function showLearn(ctx, arg, sub) {
  const { view, sync } = ctx;
  // Sub-pages get a Back button in the header: track, concept and review → Learn, lesson → its track.
  const back = ["track", "review", "lesson", "concept"].includes(arg) ? { href: "#/learn" } : null;
  const head = masthead("Learn", "", sync.getStatus(), back);
  const wait = loading();
  view.replaceChildren(head, wait);
  try { await Promise.all([loadAll(sync), ctx.meReady]); } catch {
    if (ctx.alive()) wait.replaceWith(h("p", { class: "empty" }, "Couldn't load the course. Check your connection."));
    return;
  }
  if (!ctx.alive()) return;
  wait.remove();
  const lessonTrack = arg === "lesson" ? findLesson(sub)?.track : null;
  if (lessonTrack) {
    // A lesson's Back goes to its track (known once the course has loaded).
    const fresh = masthead("Learn", "", sync.getStatus(), { href: `#/learn/track/${lessonTrack.id}` });
    const hadFocus = head.contains(document.activeElement);
    head.replaceWith(fresh);
    if (hadFocus) fresh.querySelector("h1").focus({ preventScroll: true });
  }
  if (arg === "review") return review(ctx);
  if (arg === "lesson" && sub) return lessonPage(ctx, sub);
  if (arg === "track" && sub) return trackPage(ctx, sub);
  if (arg === "concept" && sub) return conceptPage(ctx, sub);
  return overview(ctx);
}

/** A lesson's readiness and length, for the continuation screen: "ready · 9 min" or "not written yet". */
async function readiness(sync, id) {
  if (!written[id]) return runningSince(`lesson:${id}`) ? "being written" : "not written yet";
  const L = await loadGenerated(sync, `data/learn/${id}.json`);
  return L?.sections ? `ready · ${lessonMinutes(L)} min` : "ready";
}

/** Learn's first screen: what to do next. Resume, review, then each track's next lesson; descriptions are on the track pages. */
async function overview(ctx) {
  const { view, sync } = ctx;
  const { session, due } = reviewSession(srs(), today());
  const last = store.get("lessonOpened", null);
  const lastFound = last && findLesson(last.id);
  const resumable = lastFound && !doneSet(sync, lastFound.track.id).has(last.id) && written[last.id]
    && !curriculum.tracks.some((t) => nextOf(sync, t)?.id === last.id) ? lastFound : null;

  const rows = [];
  if (resumable) {
    rows.push(h("a", { class: "card next-card resume", href: `#/learn/lesson/${last.id}` },
      h("span", { class: "k" }, "Resume"), h("b", {}, resumable.lesson.title), h("span", { class: "m" }, `${label(last.id)} · opened ${fmtShort(last.at)}`)));
  }
  if (due) {
    rows.push(h("a", { class: "card review-card", href: "#/learn/review" },
      h("b", {}, `Review · ${session.length} question${session.length === 1 ? "" : "s"}`),
      h("span", {}, due > session.length ? `${due} due in all; one short session at a time.` : "About two minutes.")));
  }
  const cards = curriculum.tracks.map((t) => {
    const lessons = core(t), done = doneSet(sync, t.id), next = nextOf(sync, t);
    const n = lessons.filter((l) => done.has(l.id)).length;
    const extras = flat(t).filter((l) => l.extra).length;
    const pct = Math.round((100 * n) / lessons.length);
    const bar = h("div", { class: "bar", role: "progressbar", "aria-label": `${t.title} progress`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) }, h("i", {}));
    bar.firstChild.style.width = `${pct}%`;
    const ready = h("span", { class: "ready" }, next && written[next.id] ? "ready" : "");
    if (next) readiness(sync, next.id).then((r) => { ready.textContent = r; });
    // Each track is a teaching slide: a frosted label in the track's colour, and a stained specimen.
    return h("section", { class: `card track slide-card ${t.id}`, "aria-labelledby": `track-${t.id}` },
      h("div", { class: "slide-top short" },
        h("h2", { class: "frost", id: `track-${t.id}` }, h("span", {}, t.title), h("span", { class: "lot" }, `${n}/${lessons.length} core`)),
        h("div", { class: "glass" }, specimen(seedOf(t.id), t.id === "bio" ? "he" : "hema"))),
      bar,
      next ? h("p", { class: "next-line" }, h("span", { class: "k" }, `Next · ${label(next.id)}`), h("b", {}, next.title), h("span", { class: "m" }, next.unit.title, " · ", ready))
        : h("p", {}, "Track complete."),
      h("div", { class: "actions" },
        next ? h("a", { class: "btn primary", href: `#/learn/lesson/${next.id}` }, n ? "Continue" : "Start") : null,
        h("a", { class: "btn", href: `#/learn/track/${t.id}` }, "All lessons")),
      extras ? h("p", { class: "note" }, `Plus ${extras} optional advanced lesson${extras === 1 ? "" : "s"} you added.`) : null);
  });
  view.append(...kids(rows, cards, await exploreConcepts(),
    sync.getToken() ? null : h("p", { class: "note" }, "Lessons are written a few ahead of your place in the course by the daily run. To have them follow your progress on every device, connect GitHub in ", h("a", { href: "#/settings" }, "Settings"), ".")));
}

/** "Explore concepts": the topics of papers you've opened, each leading to its lessons and papers. */
async function exploreConcepts() {
  let papers = [];
  try { papers = (await getJSON("data/archive.json")).papers ?? []; } catch { /* offline: show the vocabulary */ }
  const opened = store.get("reading", {});
  const counts = new Map();
  for (const p of papers) {
    const href = `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}`;
    const w = opened[href] ? 3 : 1;
    for (const id of p.tags ?? topicTags(p).map((t) => t.id)) counts.set(id, (counts.get(id) ?? 0) + w);
  }
  const ids = counts.size ? [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a)).slice(0, 10) : VOCAB.slice(0, 10).map((c) => c.id);
  return h("section", { class: "explore", "aria-labelledby": "explore-h" },
    h("h2", { class: "section-title", id: "explore-h" }, "Explore concepts"),
    h("p", { class: "note" }, "Topics from the papers you read, each with its lessons and papers."),
    h("div", { class: "chips wrap" }, ids.map((id) => conceptById(id)).filter(Boolean).map((c) => h("a", { class: "chip", href: `#/learn/concept/${c.id}` }, c.label))));
}

/** A concept: its definition, the lessons that teach it (with readiness), and papers about it. */
async function conceptPage(ctx, id) {
  const { view, sync } = ctx;
  const c = conceptById(id);
  if (!c) { view.append(h("p", { class: "empty" }, "There's no such concept.")); return; }
  const lessons = lessonsForConcept(id, base, 5);
  let papers = [];
  try { papers = ((await getJSON("data/archive.json")).papers ?? []).filter((p) => (p.tags ?? topicTags(p).map((t) => t.id)).includes(id)).slice(0, 8); } catch { /* offline */ }
  if (!ctx.alive()) return;
  view.append(...kids(
    h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, KIND_LABEL[c.kind])),
    h("h2", { class: "title" }, c.label[0].toUpperCase() + c.label.slice(1)),
    h("p", { class: "tldr" }, c.def),
    h("h3", { class: "section-title" }, "Lessons"),
    lessons.length ? lessons.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` },
      h("div", { class: "t" }, doneSet(sync, l.track).has(l.id) ? h("span", { class: "done" }, icon("check"), h("span", { class: "sr-only" }, "Done: ")) : null, l.title),
      h("div", { class: "m" }, [label(l.id), written[l.id] ? "ready" : "not written yet"].join(" · "))))
      : h("p", { class: "note" }, "No lesson in the course covers this one directly."),
    h("h3", { class: "section-title" }, "Papers"),
    papers.length ? papers.map((p) => h("a", { class: "item", href: `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}` },
      h("div", { class: "t" }, p.title), h("div", { class: "m" }, [fmtShort(p.date), p.venue].join(" · "))))
      : h("p", { class: "note" }, "No papers on this yet.")));
}

/** The lesson list: one collapsible section per unit with its progress; the unit you're in is open. */
function trackPage(ctx, trackId) {
  const { view, sync } = ctx;
  const t = curriculum.tracks.find((x) => x.id === trackId);
  if (!t) return overview(ctx);
  const done = doneSet(sync, t.id);
  const next = nextOf(sync, t);
  const current = t.units.find((u) => u.lessons.some((l) => l.id === next?.id));
  view.append(h("h2", { class: "title" }, t.title), h("p", { class: "track-blurb" }, t.blurb));
  for (const u of t.units) {
    const coreLessons = u.lessons.filter((l) => !l.extra);
    const n = coreLessons.filter((l) => done.has(l.id)).length;
    view.append(h("details", { class: "unit", open: u === current },
      h("summary", {}, h("h3", {}, u.title), h("span", { class: "count", "aria-label": `${n} of ${coreLessons.length} done` }, `${n}/${coreLessons.length}`)),
      ...u.lessons.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` },
        h("div", { class: "t" }, done.has(l.id) ? h("span", { class: "done" }, icon("check"), h("span", { class: "sr-only" }, "Done: ")) : null, l.title,
          l.extra ? tag("optional", "accent") : null,
          written[l.id] ? null : tag(runningSince(`lesson:${l.id}`) ? "being written" : "not written")))),
      moreControl(ctx, t, u),
      u.resources?.length ? h("div", { class: "resources" }, "Read more: ", u.resources.map((r, i) => [i ? " · " : "", h("a", { href: r.url, target: "_blank", rel: "noopener noreferrer" }, r.title)])) : null));
  }
}

/** "+ Add 3 more advanced lessons" for a unit (GitHub Actions writes the outlines, ~1–2 minutes). */
function moreControl(ctx, track, unit) {
  const before = unit.lessons.filter((l) => l.extra).length;
  const failure = extrasFile?.failures?.[unit.id];
  if (!ctx.sync.getToken()) return null;
  return h("div", { class: "more-lessons" }, writeControl(ctx.sync, {
    kind: "extend", id: unit.id, path: "data/learn/extras.json", label: "+ Add 3 optional advanced lessons",
    done: (f, since) => (f?.units?.[unit.id]?.length ?? 0) > before || (f?.failures?.[unit.id]?.at ?? 0) > since,
    onReady: () => { if (ctx.alive()) showLearn(ctx, "track", track.id); },
  }), failure ? h("p", { class: "note" }, `The last try didn't work (${failure.error}). You can try again.`) : null);
}

/**
 * One line of AI text: **bold**, *italics*, `code` and $math$. The math is set aside first (as
 * private-use markers), so a * or ` inside a formula isn't read as formatting.
 */
function inline(s) {
  const math = [];
  const marked = splitMath(s).map((p) => p.text ?? `\uE000${math.push(p) - 1}\uE001`).join("");
  const withMath = (t) => glue(t.split(/\uE000(\d+)\uE001/).map((x, i) => (i % 2 ? mathNode(math[x].tex, math[x].display) : x)));
  return marked.split(/(\*\*[^*]+\*\*|\*[^*\s](?:[^*]*[^*\s])?\*|`[^`]+`)/).filter(Boolean).map((part) =>
    part.startsWith("**") && part.endsWith("**") ? h("b", {}, withMath(part.slice(2, -2)))
      : part.length > 2 && part.startsWith("*") && part.endsWith("*") ? h("i", {}, withMath(part.slice(1, -1)))
        : part.startsWith("`") && part.endsWith("`") ? h("code", {}, part.slice(1, -1)) : withMath(part));
}

/** Tiny safe renderer: paragraphs, "- " bullets, and inline(). Builds DOM nodes, never HTML strings. */
function rich(text) {
  return text.split(/\n\s*\n/).map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => /^[-•*] /.test(l))) return h("ul", { "data-hl": "" }, lines.map((l) => h("li", {}, inline(l.replace(/^[-•*] /, "")))));
    return h("p", { "data-hl": "" }, inline(lines.join(" ")));
  });
}
const plain = (s) => speakable(s).replace(/\*\*|\*|`/g, "");

/** When you came to this lesson from a paper: the way back, and the concept you were after. */
function fromPaper(id) {
  try { const f = JSON.parse(sessionStorage.getItem("potd.from")); return f?.href && f.lesson === id ? f : null; } catch { return null; }
}
const backToPaper = (from) => (from ? h("div", { class: "from-paper" }, h("button", { class: "link", onclick: () => goBack(from.href) }, icon("back"), "Back to the paper"),
  h("span", { class: "note" }, from.title)) : null);

async function lessonPage(ctx, id) {
  const { view, sync } = ctx;
  const found = findLesson(id);
  if (!found) { view.append(h("p", { class: "empty" }, "There's no such lesson.")); return; }
  const { track, lesson } = found;
  const from = fromPaper(id);
  const wait = loading();
  view.append(wait);
  const L = await loadGenerated(sync, `data/learn/${id}.json`);
  if (!ctx.alive()) return;
  wait.remove();
  if (!L || L.status === "failed") {
    // Not written yet: what it covers and where to read about it now; writing it needs GitHub.
    view.append(...kids(
      backToPaper(from),
      h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, track.title), h("span", { class: "chip" }, lesson.unit.title), h("span", { class: "chip" }, label(id))),
      h("h2", { class: "title" }, lesson.title),
      h("p", { class: "note" }, "Not written yet. In short, it covers:"),
      h("p", { class: "tldr" }, lesson.focus),
      from?.term ? h("div", { class: "why" }, h("b", {}, from.term[0].toUpperCase() + from.term.slice(1)), h("p", {}, from.definition)) : null,
      lesson.unit.resources?.length ? [h("h3", { class: "section-title" }, "Read about it now"), h("div", { class: "resources" }, lesson.unit.resources.map((r) => h("a", { class: "item", href: r.url, target: "_blank", rel: "noopener noreferrer" }, h("div", { class: "t" }, r.title, icon("out")))))] : null,
      h("h3", { class: "section-title" }, "The full lesson"),
      L?.status === "failed" ? h("p", { class: "warn" }, `The last try to write this lesson didn't work${L.error ? ` (${L.error})` : ""}. You can try again.`) : null,
      sync.getToken() ? writeControl(sync, {
        kind: "lesson", id, path: `data/learn/${id}.json`, label: L ? "Try again" : "Write this lesson now",
        done: (f, since) => !!f && (f.status !== "failed" || (f.at ?? 0) > since),     // an old failure doesn't count
        onReady: (f) => {
          if (f?.status !== "failed") { store.set("readyLessons", { ...store.get("readyLessons", {}), [id]: today() }); announce("The lesson is ready."); }
          else announce("Writing the lesson didn't work.");
          if (ctx.alive()) showLearn(ctx, "lesson", id);
        },
      }) : null,
      h("p", { class: "note" }, sync.getToken() ? "It takes about 2 minutes, on GitHub." : ["Lessons are written a few ahead of your place in the course. To write this one now, connect GitHub in ", h("a", { href: "#/settings" }, "Settings"), "."])));
    return;
  }
  store.set("lessonOpened", { id, at: today() });
  const lessons = flat(track), i = lessons.findIndex((l) => l.id === id), next = nextOf(sync, track)?.id === id ? lessons.slice(i + 1).find((l) => !l.extra) : nextOf(sync, track);

  const listen = h("div", { class: "listen" });
  const text = [L.title + ".", plain(L.summary), ...L.sections.flatMap((s) => [s.heading + ".", plain(s.body)]), "Key ideas. " + plain(L.keyIdeas.join(" "))];
  const drawListen = () => {
    if (!speech) return listen.replaceChildren();
    if (isSpeaking()) return listen.replaceChildren(h("button", { class: "btn on", onclick: () => { stopSpeaking(); drawListen(); } }, icon("stop"), "Stop"));
    listen.replaceChildren(h("button", { class: "btn", onclick: () => { speak(text, drawListen); drawListen(); } }, icon("play"), "Listen to this lesson"));
  };
  drawListen();

  const quizHead = h("h3", { class: "section-title", tabindex: "-1" }, "Check yourself");
  const skip = h("button", { class: "link", onclick: () => {
    quizHead.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    quizHead.focus({ preventScroll: true });
  } }, "Skip to the quiz", icon("down"));

  const quizBox = h("div", { class: "quiz" });
  const answers = new Array(L.quiz.length).fill(null);
  const finish = h("div", {});
  const drawFinish = () => {
    if (answers.some((a) => a === null)) return finish.replaceChildren();
    const right = answers.filter(Boolean).length;
    sync.update((m) => {
      m.learn ??= {}; m.learn[track.id] ??= { done: [] };
      if (!m.learn[track.id].done.includes(id)) m.learn[track.id].done.push(id);
    }, `Learn: finished ${id}`);
    store.set("lessonLog", { ...store.get("lessonLog", {}), [id]: today() });
    announce(`${right} of ${L.quiz.length} correct. Lesson done.`);
    finish.replaceChildren(h("p", { class: "result" }, `${right}/${L.quiz.length} correct. Lesson done${right < L.quiz.length ? "; the ones you missed come back tomorrow" : ""}.`),
      h("div", { class: "actions" },
        from ? h("button", { class: "btn primary", onclick: () => goBack(from.href) }, icon("back"), "Back to the paper") : null,
        next ? h("a", { class: from ? "btn" : "btn primary", href: `#/learn/lesson/${next.id}` }, `Next: ${next.title}`) : h("span", { class: "note" }, "That's the last lesson of this track."),
        h("a", { class: "btn", href: "#/learn" }, "Back to Learn")));
  };
  L.quiz.forEach((q, k) => quizBox.append(question(q, `${id}#${k}`, (isRight) => { answers[k] = isRight; drawFinish(); })));

  // Reading progress: a thin bar along the top while you scroll the lesson.
  const progress = h("div", { class: "read-progress", "aria-hidden": "true" }, h("i", {}));
  let frame = 0;
  const onScroll = () => {
    if (!progress.isConnected) { removeEventListener("scroll", onScroll); return; }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - innerHeight;
      progress.firstChild.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    });
  };
  addEventListener("scroll", onScroll, { passive: true });

  // The slide masthead: the lesson's label, and its unit as a tray of slides (done ones checked).
  const done = doneSet(sync, track.id), unit = lesson.unit.lessons, at = unit.findIndex((l) => l.id === id);
  const coreLessons = core(track), ci = coreLessons.findIndex((l) => l.id === id);
  const mast = h("div", { class: `slide-mast ${track.id}`, "aria-hidden": "true" },
    h("div", { class: "frost" }, h("b", {}, label(id)), h("span", {}, ci >= 0 ? `Lesson ${ci + 1} of ${coreLessons.length}` : "Optional lesson")),
    h("div", { class: "tray" },
      h("div", { class: "slots" }, unit.map((l, k) => h("span", { class: "s" + (done.has(l.id) ? " done" : "") + (k === at ? " now" : "") }, k === at ? String(k + 1) : done.has(l.id) ? icon("check") : null))),
      h("div", { class: "cap" }, h("span", {}, lesson.unit.title), h("span", {}, `${unit.filter((l) => done.has(l.id)).length}/${unit.length}`))));

  const href = `#/learn/lesson/${id}`, meta = { title: L.title, venue: track.title, date: null, kind: "lesson" };
  const notes = notesBox(href, meta);
  const body = h("div", { class: "lesson-body" },
    h("p", { class: "tldr", "data-hl": "" }, inline(L.summary)),
    h("div", { class: "lesson-tools" }, listen, skip),
    ...L.sections.flatMap((s) => [h("h3", { class: "lesson-h" }, s.heading), ...rich(s.body)]),
    h("section", { class: "summary" }, h("h3", { class: "summary-head" }, "Key ideas"), h("ul", { "data-hl": "" }, L.keyIdeas.map((k) => h("li", {}, inline(k))))),
    L.inYourData ? h("div", { class: "why" }, h("b", {}, "In your data"), h("p", { "data-hl": "" }, inline(L.inYourData))) : null);
  view.append(...kids(
    progress,
    backToPaper(from),
    mast,
    h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, track.title), h("span", { class: "chip" }, lesson.unit.title), h("span", { class: "chip" }, `${lessonMinutes(L)} min read`)),
    h("h2", { class: "title" }, L.title),
    body,
    quizHead,
    quizBox, finish,
    notes.el,
    lesson.unit.resources?.length ? [h("h3", { class: "section-title" }, "Read more"), h("div", { class: "resources" }, lesson.unit.resources.map((r) => h("a", { class: "item", href: r.url, target: "_blank", rel: "noopener noreferrer" }, h("div", { class: "t" }, r.title, icon("out")))))] : null,
    h("p", { class: "note" }, `Written by AI (${L.model}) from a hand-made syllabus. For anything important, check the sources above.`)));
  enableHighlights(body, href, meta, notes.redraw);
  onScroll();
}

/**
 * One multiple-choice question, options in a fresh random order each time (graded by the text, so
 * the stored position of the right answer tells nothing); records the result for spaced review.
 * `after` (optional) is shown with the explanation, e.g. a link back to the lesson.
 */
function question(q, cardId, onAnswer, after = null) {
  const box = h("div", { class: "q", role: "group", "aria-label": plain(q.q) });
  const explain = h("div", { class: "explain", hidden: true }, q.explain ? h("p", {}, inline(q.explain)) : null, after);
  const correct = q.options[q.answer];
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const opts = order.map((j) => {
    const text = q.options[j];
    const mark = h("span", { class: "mark", "aria-hidden": "true" });
    const note = h("span", { class: "your" });
    const b = h("button", { class: "opt", onclick: () => {
      if (box.dataset.answered) return;
      box.dataset.answered = "1";
      const right = text === correct;
      for (const o of opts) {
        o.el.disabled = true;
        if (o.text === correct) { o.el.classList.add("right"); o.mark.replaceChildren(icon("check")); }
      }
      if (!right) { b.classList.add("wrong"); mark.replaceChildren(icon("cross")); }
      note.textContent = right ? "Your answer · right" : "Your answer";
      explain.hidden = false;
      const all = srs();
      all[cardId] = gradeCard(all[cardId], q, right, today());
      store.set("srs", all);
      announce(right ? "Right." : `Not quite. The answer is: ${plain(correct)}`);
      onAnswer(right);
    } }, mark, h("span", { class: "otext" }, inline(text)), note);
    return { el: b, text, mark };
  });
  box.append(h("p", { class: "qtext" }, inline(q.q)), ...opts.map((o) => o.el), explain);
  return box;
}

/** Review: a short session of due questions (missed and overdue first), with what's left and when the next is due. */
function review(ctx) {
  const { view, sync } = ctx;
  const box = h("div", {});
  view.append(h("h2", { class: "title" }, "Review"), box);
  const nextLessonLink = () => {
    const t = curriculum.tracks.map((x) => ({ t: x, l: nextOf(sync, x) })).find((x) => x.l);
    return t ? h("a", { class: "btn primary", href: `#/learn/lesson/${t.l.id}` }, `Next lesson: ${t.l.title}`) : null;
  };
  const draw = () => {
    const { session, due, nextDue } = reviewSession(srs(), today());
    if (!session.length) {
      box.replaceChildren(...kids(h("p", { class: "empty" }, "Nothing due. You're all caught up."),
        nextDue ? h("p", { class: "note" }, `Next review: ${fmtShort(nextDue.date)} (${nextDue.count} question${nextDue.count === 1 ? "" : "s"}).`)
          : h("p", { class: "note" }, "Questions from lesson quizzes come back here on a spaced schedule."),
        h("div", { class: "actions" }, nextLessonLink(), h("a", { class: "btn", href: "#/learn" }, "Back to Learn"))));
      return;
    }
    let left = session.length, right = 0;
    const count = h("p", { class: "note session-count", role: "status" });
    const setCount = () => { count.textContent = `${session.length - left} of ${session.length} answered${due > session.length ? ` · ${due - session.length} more due after this` : ""}`; };
    setCount();
    const end = h("div", {});
    box.replaceChildren(count,
      ...session.map(([id, c]) => {
        const lessonId = id.split("#")[0], found = findLesson(lessonId);
        const link = found ? h("a", { class: "link from-lesson", href: `#/learn/lesson/${lessonId}` }, `From ${label(lessonId)}: ${found.lesson.title}`, icon("next")) : null;
        return question(c.q, id, (ok) => {
          right += ok ? 1 : 0;
          left--; setCount();
          if (left) return;
          const after = reviewSession(srs(), today());
          end.replaceChildren(h("p", { class: "result" }, `Session done: ${right} of ${session.length} right.`),
            h("p", { class: "note" }, after.due ? `${after.due} question${after.due === 1 ? "" : "s"} still due. Another short session, or stop here: they wait.` : "That's everything due today."),
            h("div", { class: "actions" },
              after.due ? h("button", { class: "btn primary", onclick: () => { draw(); scrollTo(0, 0); } }, `Another ${Math.min(SESSION, after.due)}`) : nextLessonLink(),
              h("a", { class: "btn", href: "#/learn" }, "Back to Learn")));
          announce(`Session done: ${right} of ${session.length} right.`);
        }, link);
      }),
      end);
  };
  draw();
}

/**
 * Today's Continue learning card: the next lesson of each track (readiness, minutes) and a short
 * review. Options, not a to-do list. Filled in after the paper has rendered; hidden if empty.
 */
export function learnHook(ctx) {
  const box = h("section", { class: "card learn-hook", "aria-labelledby": "learn-hook-h" });
  (async () => {
    try { await Promise.all([loadCourse(ctx.sync), ctx.meReady]); } catch { return; }
    const rows = [];
    for (const t of curriculum.tracks) {
      const next = nextOf(ctx.sync, t);
      if (!next) continue;
      const r = await readiness(ctx.sync, next.id);
      rows.push(h("a", { class: `hook-row ${t.id}`, href: `#/learn/lesson/${next.id}` },
        h("span", { class: "k" }, `${t.title} · ${label(next.id)}`), h("span", { class: "t" }, next.title), h("span", { class: "m" }, r.replace("ready · ", ""))));
    }
    const { session, due } = reviewSession(srs(), today());
    if (due) rows.push(h("a", { class: "hook-row review", href: "#/learn/review" }, h("span", { class: "k" }, "Review"), h("span", { class: "t" }, `A short review · ${session.length} question${session.length === 1 ? "" : "s"}`), h("span", { class: "m" }, `${due} due`)));
    if (!ctx.alive() || !rows.length) return;
    box.replaceChildren(h("h3", { class: "hook-head", id: "learn-hook-h" }, "Continue learning"), h("p", { class: "note" }, "Pick one, if you have a few minutes."), ...rows);
  })();
  return box;
}
