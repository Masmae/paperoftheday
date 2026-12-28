// Learn: two tracks (Biology, AI/ML) from learn/curriculum.json. Lessons are written ahead of
// your progress by the daily run (data/learn/<id>.json). Finishing a lesson's quiz marks it
// done (saved to data/me.json, so the next lessons get written); missed and answered questions
// come back for review on a spaced schedule (kept on this device).
import { h, store, getJSON, masthead, kids, loading, localToday, announce, icon } from "./dom.js";
import { specimen } from "./art.js";
import { seedOf } from "./look.js";
import { speech, speak, stopSpeaking, isSpeaking } from "./speech.js";
import { readingMinutes } from "./text.js";
import { writeControl, loadGenerated, runningSince } from "./ondemand.js";

const INTERVALS = [1, 3, 7, 16, 35, 90];          // days until the next review, by box
// Review days follow this device's calendar, so "tomorrow" starts at midnight, not at UTC midnight.
const today = localToday;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
let base = null, curriculum = null, written = null, extrasFile = null;

async function loadAll(sync) {
  base ??= await getJSON("learn/curriculum.json");
  // Lessons added to units later ("+ Add more advanced lessons"), appended to the end of their unit.
  extrasFile = await loadGenerated(sync, "data/learn/extras.json");
  const extras = extrasFile?.units ?? {};
  curriculum = { ...base, tracks: base.tracks.map((t) => ({ ...t, units: t.units.map((u) => ({ ...u, lessons: [...u.lessons, ...(extras[u.id] ?? []).map((l) => ({ ...l, extra: true }))] })) })) };
  // Published index + lessons this device saw written on demand (before the index catches up).
  written = { ...(await getJSON("data/learn/index.json").catch(() => ({ lessons: {} }))).lessons, ...store.get("readyLessons", {}) };
}
const flat = (track) => track.units.flatMap((u) => u.lessons.map((l) => ({ ...l, unit: u })));
const findLesson = (id) => { for (const t of curriculum.tracks) for (const l of flat(t)) if (l.id === id) return { track: t, lesson: l }; return null; };
const doneSet = (sync, trackId) => new Set(sync.getMe().learn?.[trackId]?.done ?? []);
const srs = () => store.get("srs", {});
const dueCards = () => Object.entries(srs()).filter(([, c]) => c.due <= today());
const lessonMinutes = (L) => readingMinutes([L.summary, ...L.sections.map((s) => s.body), ...(L.keyIdeas ?? []), L.inYourData].join(" "));
const tag = (text, cls = "") => h("span", { class: `tag ${cls}`.trim() }, text);

export async function showLearn(ctx, arg, sub) {
  const { view, sync } = ctx;
  // Sub-pages get a Back button in the header: track → Learn, lesson → its track, review → Learn.
  const back = arg === "track" || arg === "review" || arg === "lesson" ? { href: "#/learn", label: "Learn" } : null;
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
  overview(ctx);
}

function overview({ view, sync }) {
  const due = dueCards().length;
  view.append(...kids(
    due ? h("a", { class: "card review-card", href: "#/learn/review" }, h("b", {}, `Review · ${due} question${due === 1 ? "" : "s"} due`), h("span", {}, "Spaced repetition of past quizzes")) : null,
    ...curriculum.tracks.map((t) => {
      const lessons = flat(t), done = doneSet(sync, t.id);
      const next = lessons.find((l) => !done.has(l.id));
      const pct = Math.round((100 * done.size) / lessons.length);
      const bar = h("div", { class: "bar", role: "progressbar", "aria-label": `${t.title} progress`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) }, h("i", {}));
      bar.firstChild.style.width = `${pct}%`;
      // Each track is a teaching slide: a frosted label in the track's colour, and a stained specimen.
      return h("section", { class: `card track slide-card ${t.id}` },
        h("div", { class: "slide-top" },
          h("h2", { class: "frost" }, h("span", {}, t.title), h("span", { class: "lot" }, `${done.size}/${lessons.length} lessons`)),
          h("div", { class: "glass" }, specimen(seedOf(t.id), t.id === "bio" ? "he" : "hema"))),
        h("p", {}, t.blurb), bar,
        next ? h("div", { class: "actions" },
          written[next.id] ? h("a", { class: "btn primary", href: `#/learn/lesson/${next.id}` }, done.size ? "Continue" : "Start")
            : h("a", { class: "btn primary", href: `#/learn/lesson/${next.id}` }, runningSince(`lesson:${next.id}`) ? "Being written…" : "Write it now"),
          h("a", { class: "btn", href: `#/learn/track/${t.id}` }, "All lessons")) : h("p", {}, "Track complete 🎉"),
        next ? h("p", { class: "note" }, `Next: ${next.title} · ${next.unit.title}`) : null);
    }),
    sync.getToken() ? null : h("p", { class: "warn" }, "Connect GitHub in ", h("a", { href: "#/settings" }, "Settings"), " so the daily run knows how far you are and writes the next lessons.")));
}

/** The lesson list: one collapsible section per unit with its progress; the unit you're in is open. */
function trackPage(ctx, trackId) {
  const { view, sync } = ctx;
  const t = curriculum.tracks.find((x) => x.id === trackId);
  if (!t) return overview(ctx);
  const done = doneSet(sync, t.id);
  const current = t.units.find((u) => u.lessons.some((l) => !done.has(l.id)));
  view.append(h("h2", { class: "title" }, t.title));
  for (const u of t.units) {
    const n = u.lessons.filter((l) => done.has(l.id)).length;
    view.append(h("details", { class: "unit", open: u === current },
      h("summary", {}, h("h3", {}, u.title), h("span", { class: "count", "aria-label": `${n} of ${u.lessons.length} done` }, `${n}/${u.lessons.length}`)),
      ...u.lessons.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` },
        h("div", { class: "t" }, done.has(l.id) ? h("span", { class: "done" }, icon("check"), h("span", { class: "sr-only" }, "Done: ")) : null, l.title,
          l.extra ? tag("added", "accent") : null,
          written[l.id] ? null : tag(runningSince(`lesson:${l.id}`) ? "being written" : "not written")))),
      moreControl(ctx, t, u),
      u.resources?.length ? h("div", { class: "resources" }, "Read more: ", u.resources.map((r, i) => [i ? " · " : "", h("a", { href: r.url, target: "_blank", rel: "noopener noreferrer" }, r.title)])) : null));
  }
}

/** "+ Add 3 more advanced lessons" for a unit (GitHub Actions writes the outlines, ~1–2 minutes). */
function moreControl(ctx, track, unit) {
  const before = unit.lessons.filter((l) => l.extra).length;
  const failure = extrasFile?.failures?.[unit.id];
  return h("div", { class: "more-lessons" }, writeControl(ctx.sync, {
    kind: "extend", id: unit.id, path: "data/learn/extras.json", label: "+ Add 3 more advanced lessons",
    done: (f, since) => (f?.units?.[unit.id]?.length ?? 0) > before || (f?.failures?.[unit.id]?.at ?? 0) > since,
    onReady: () => { if (ctx.alive()) showLearn(ctx, "track", track.id); },
  }), failure ? h("p", { class: "note" }, `The last try didn't work (${failure.error}). You can try again.`) : null);
}

/** Tiny safe renderer: paragraphs, "- " bullets, **bold**, *italics*, `code`. Builds DOM nodes, never HTML strings. */
function rich(text) {
  const inline = (s) => s.split(/(\*\*[^*]+\*\*|\*[^*\s](?:[^*]*[^*\s])?\*|`[^`]+`)/).filter(Boolean).map((part) =>
    part.startsWith("**") && part.endsWith("**") ? h("b", {}, part.slice(2, -2))
      : part.length > 2 && part.startsWith("*") && part.endsWith("*") ? h("i", {}, part.slice(1, -1))
        : part.startsWith("`") && part.endsWith("`") ? h("code", {}, part.slice(1, -1)) : part);
  return text.split(/\n\s*\n/).map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => /^[-•*] /.test(l))) return h("ul", {}, lines.map((l) => h("li", {}, inline(l.replace(/^[-•*] /, "")))));
    return h("p", {}, inline(lines.join(" ")));
  });
}
const plain = (s) => s.replace(/\*\*|\*|`/g, "");

async function lessonPage(ctx, id) {
  const { view, sync } = ctx;
  const found = findLesson(id);
  if (!found) { view.append(h("p", { class: "empty" }, "There's no such lesson.")); return; }
  const { track, lesson } = found;
  const wait = loading();
  view.append(wait);
  const L = await loadGenerated(sync, `data/learn/${id}.json`);
  if (!ctx.alive()) return;
  wait.remove();
  if (!L || L.status === "failed") {
    // Not written yet (or the last on-demand try failed): offer to write it now (GitHub Actions, about 2 minutes).
    view.append(...kids(
      h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, track.title), h("span", { class: "chip" }, lesson.unit.title)),
      h("h2", { class: "title" }, lesson.title),
      L?.status === "failed" ? h("p", { class: "warn" }, `The last try to write this lesson didn't work${L.error ? ` (${L.error})` : ""}. You can try again.`) : null,
      writeControl(sync, {
        kind: "lesson", id, path: `data/learn/${id}.json`, label: L ? "Try again" : "Write this lesson now",
        done: (f, since) => !!f && (f.status !== "failed" || (f.at ?? 0) > since),     // an old failure doesn't count
        onReady: (f) => {
          if (f?.status !== "failed") { store.set("readyLessons", { ...store.get("readyLessons", {}), [id]: today() }); announce("The lesson is ready."); }
          else announce("Writing the lesson didn't work.");
          if (ctx.alive()) showLearn(ctx, "lesson", id);
        },
      }),
      h("p", { class: "note" }, "Lessons are normally written a few ahead of where you are, during the daily run.")));
    return;
  }
  const lessons = flat(track), i = lessons.findIndex((l) => l.id === id), next = lessons[i + 1];

  const listen = h("div", { class: "listen" });
  const text = [L.title + ".", L.summary, ...L.sections.flatMap((s) => [s.heading + ".", plain(s.body)]), "Key ideas. " + L.keyIdeas.join(" ")];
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
    announce(`${right} of ${L.quiz.length} correct. Lesson done.`);
    finish.replaceChildren(h("p", { class: "result" }, `${right}/${L.quiz.length} correct. Lesson done${right < L.quiz.length ? "; the ones you missed come back tomorrow" : ""}.`),
      h("div", { class: "actions" },
        next ? h("a", { class: "btn primary", href: `#/learn/lesson/${next.id}` }, `Next: ${next.title}`) : h("span", { class: "note" }, "That's the last lesson of this track."),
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
  const mast = h("div", { class: `slide-mast ${track.id}`, "aria-hidden": "true" },
    h("div", { class: "frost" }, h("b", {}, id.toUpperCase().replace("-", "·")), h("span", {}, `Lesson ${i + 1} of ${lessons.length}`)),
    h("div", { class: "tray" },
      h("div", { class: "slots" }, unit.map((l, k) => h("span", { class: "s" + (done.has(l.id) ? " done" : "") + (k === at ? " now" : "") }, k === at ? String(k + 1) : done.has(l.id) ? icon("check") : null))),
      h("div", { class: "cap" }, h("span", {}, lesson.unit.title), h("span", {}, `${unit.filter((l) => done.has(l.id)).length}/${unit.length}`))));

  view.append(...kids(
    progress,
    mast,
    h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, track.title), h("span", { class: "chip" }, lesson.unit.title), h("span", { class: "chip" }, `${lessonMinutes(L)} min read`)),
    h("h2", { class: "title" }, L.title),
    h("p", { class: "tldr" }, L.summary),
    h("div", { class: "lesson-tools" }, listen, skip),
    ...L.sections.flatMap((s) => [h("h3", { class: "lesson-h" }, s.heading), ...rich(s.body)]),
    h("section", { class: "summary" }, h("h3", { class: "summary-head" }, "Key ideas"), h("ul", {}, L.keyIdeas.map((k) => h("li", {}, k)))),
    L.inYourData ? h("div", { class: "why" }, h("b", {}, "In your data"), h("p", {}, L.inYourData)) : null,
    quizHead,
    quizBox, finish,
    lesson.unit.resources?.length ? [h("h3", { class: "section-title" }, "Read more"), h("div", { class: "resources" }, lesson.unit.resources.map((r) => h("a", { class: "item", href: r.url, target: "_blank", rel: "noopener noreferrer" }, h("div", { class: "t" }, r.title, icon("out")))))] : null,
    h("p", { class: "note" }, `Written by AI (${L.model}) from a hand-made syllabus. For anything important, check the sources above.`)));
  onScroll();
}

/**
 * One multiple-choice question, options in a fresh random order each time (graded by the text, so
 * the stored position of the right answer tells nothing); records the result for spaced review.
 */
function question(q, cardId, onAnswer) {
  const box = h("div", { class: "q", role: "group", "aria-label": q.q });
  const explain = h("p", { class: "explain", hidden: true }, q.explain ?? "");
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
      grade(cardId, q, right);
      announce(right ? "Right." : `Not quite. The answer is: ${correct}`);
      onAnswer(right);
    } }, mark, h("span", { class: "otext" }, text), note);
    return { el: b, text, mark };
  });
  box.append(h("p", { class: "qtext" }, q.q), ...opts.map((o) => o.el), explain);
  return box;
}

function grade(cardId, q, right) {
  const all = srs();
  const c = all[cardId] ?? { box: 0, q };
  c.box = right ? Math.min(INTERVALS.length - 1, c.box + 1) : 0;
  c.due = addDays(right ? INTERVALS[c.box] : 1);
  c.q = q;
  all[cardId] = c;
  store.set("srs", all);
}

function review({ view }) {
  const due = dueCards().sort(() => Math.random() - 0.5).slice(0, 15);
  view.append(h("h2", { class: "title" }, "Review"));
  if (!due.length) { view.append(h("p", { class: "empty" }, "Nothing due. Nice!")); return; }
  let left = due.length;
  const done = h("div", {});
  view.append(...kids(h("p", { class: "note" }, `${due.length} question${due.length === 1 ? "" : "s"}. Right answers come back later each time; misses come back tomorrow.`),
    ...due.map(([id, c]) => question(c.q, id, () => { if (--left === 0) done.replaceChildren(h("p", { class: "result" }, "Review done."), h("a", { class: "btn", href: "#/learn" }, "Back to Learn")); })),
    done));
}

/**
 * Today's small Learn card: the next lesson of each track (with its reading time) and reviews due.
 * Filled in after the paper has rendered; empty (and hidden) if there's nothing to show.
 */
export function learnHook(ctx) {
  const box = h("section", { class: "card learn-hook", "aria-labelledby": "learn-hook-h" });
  (async () => {
    try { await Promise.all([loadAll(ctx.sync), ctx.meReady]); } catch { return; }
    const rows = [];
    for (const t of curriculum.tracks) {
      const done = doneSet(ctx.sync, t.id);
      const next = flat(t).find((l) => !done.has(l.id));
      if (!next) continue;
      const L = written[next.id] ? await loadGenerated(ctx.sync, `data/learn/${next.id}.json`) : null;
      rows.push(h("a", { class: `hook-row ${t.id}`, href: `#/learn/lesson/${next.id}` },
        h("span", { class: "k" }, t.title), h("span", { class: "t" }, next.title),
        h("span", { class: "m" }, L?.sections ? `${lessonMinutes(L)} min` : "not written yet")));
    }
    const due = dueCards().length;
    if (due) rows.push(h("a", { class: "hook-row review", href: "#/learn/review" }, h("span", { class: "k" }, "Review"), h("span", { class: "t" }, `${due} question${due === 1 ? "" : "s"} due`), h("span", { class: "m" }, "")));
    if (!ctx.alive() || !rows.length) return;
    box.replaceChildren(h("h3", { class: "hook-head", id: "learn-hook-h" }, "Learn · next up"), ...rows);
  })();
  return box;
}
