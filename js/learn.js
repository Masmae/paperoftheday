// Learn (Stain world): your current question and skills, the skill map, practice and review, the
// glossary, the Reference library and journal clubs; a lesson's own page and a reference topic's.
// Old lesson links (#/learn/lesson/bio-042) redirect through learn/manifest.json; the old written
// lessons stay readable as archived versions (#/learn/archive/<id>).
import { h, kids, masthead, loading, localToday, fmtShort, icon, announce, getJSON, toast } from "./dom.js";
import { skillOf, areaLabel, redirectOld, oldEntriesFor, lessonsOf } from "./course.js";
import { loadCourse, loadLesson, loadReference, loadItems, loadGlossary, loadArchive, termLookup } from "./coursedata.js";
import { STATE_LABEL, stateCounts } from "./mastery.js";
import { reviewQueue, nextDue, dueSkills, pickItem, PRACTICE } from "./retrieval.js";
import { nextLesson } from "./plan.js";
import * as P from "./progress.js";
import { block, reviewItem, transfer, applyToWork, teachBack, glossaryList, sourceList, inline, rich, choice } from "./blocks.js";
import { notesBox, enableHighlights } from "./reader.js";
import { conceptById, topicTags, KIND_LABEL } from "./topics.js";
import { mathText as m } from "./math.js";

const SUBS = { map: "Skill map", practice: "Practice", glossary: "Glossary", reference: "Reference", club: "Journal club", lesson: "Lesson", ref: "Reference", archive: "Archived lesson", concept: "Concept" };

export async function showLearn(ctx, arg, sub) {
  const { view, sync } = ctx;
  if (arg === "track") return location.replace("#/learn/map");
  if (arg === "review") return location.replace("#/learn/practice");
  const head = masthead(SUBS[arg] && arg !== "lesson" && arg !== "ref" ? SUBS[arg] : "Learn", "", sync.getStatus(), arg ? { href: "#/learn" } : null);
  const wait = loading();
  view.replaceChildren(head, wait);
  let data;
  try { data = await loadCourse(); } catch {
    if (ctx.alive()) wait.replaceWith(h("p", { class: "empty" }, "Couldn't load the course. Check your connection."));
    return;
  }
  if (!ctx.alive()) return;
  wait.remove();
  if (arg === "lesson" && sub && !data.specs.has(sub)) {
    const r = redirectOld(sub, data.manifest, data.written);
    if (r) return location.replace(r.href);
    view.append(h("p", { class: "empty" }, "There's no such lesson."));
    return;
  }
  const page = { map: skillMap, practice, glossary, reference: referenceList, club: clubList, lesson: lessonPage, ref: referencePage, archive: archivePage, concept: conceptPage }[arg];
  return page ? page(ctx, data, sub) : overview(ctx, data);
}

const stateChip = (s) => h("span", { class: `state ${s ?? "none"}` }, STATE_LABEL[s ?? "none"]);
const finishedSet = () => new Set(Object.keys(P.finished()));

/** Learn's first screen: your current question, the skills you're building, the next review, and the ways in. */
async function overview(ctx, data) {
  const { view } = ctx;
  const { course, index, specs, manifest } = data;
  const nextId = nextLesson(course, new Set(Object.keys(index.lessons)), finishedSet());
  const spec = nextId ? specs.get(nextId) : null;
  const recs = P.skillRecords();
  const sess = P.savedSession(), todayDone = sess?.day === localToday() && sess.done;
  const current = spec ? h("section", { class: "card question-card", "aria-labelledby": "cq-h" },
    h("p", { class: "k" }, `Your current question · Unit ${spec.unit.n}`),
    h("h2", { id: "cq-h", class: "sess-title" }, m(spec.unit.question)),
    h("p", { class: "sess-q" }, m(spec.title), " ", h("span", { class: "note" }, `· ${index.lessons[spec.id]?.minutes ?? 8} min`)),
    h("div", { class: "actions" }, todayDone ? h("a", { class: "btn primary", href: `#/learn/lesson/${spec.id}` }, "Study it now") : h("a", { class: "btn primary", href: "#/session" }, "Continue"),
      h("a", { class: "btn", href: "#/learn/map" }, "Skill map")))
    : h("section", { class: "card question-card" }, h("p", { class: "k" }, "Your current question"), h("p", {}, "You've studied every lesson written so far. Practice keeps them fresh; new lessons arrive in batches."));

  // Skills you've started, most advanced last; then a summary.
  const started = course.skills.filter((s) => recs[s.id] && recs[s.id].state !== "none");
  const counts = stateCounts(recs, course.skills.map((s) => s.id));
  const skillsBox = h("section", { "aria-labelledby": "sk-h" }, h("h2", { class: "section-title", id: "sk-h" }, "Skills you're building"),
    started.length ? h("ul", { class: "skill-states" }, started.slice(0, 8).map((s) => h("li", {}, h("span", {}, s.label), stateChip(recs[s.id].state))))
      : h("p", { class: "note" }, "Each lesson builds one or two skills. They move from Introduced to Practicing, Understood and Retained as you show them on new problems, not when you finish a lesson."),
    started.length ? h("p", { class: "note" }, ["introduced", "practicing", "understood", "retained"].filter((k) => counts[k]).map((k) => `${counts[k]} ${STATE_LABEL[k].toLowerCase()}`).join(" · ")) : null);

  const items = await loadItems().catch(() => ({}));
  if (!ctx.alive()) return;
  const due = dueSkills(P.schedule(), localToday()).filter((s) => items[s]?.length);
  const nd = nextDue(P.schedule(), localToday());
  const reviewBox = h("a", { class: "card review-card", href: "#/learn/practice" },
    h("b", {}, due.length ? `Review · ${Math.min(due.length, PRACTICE)} question${due.length === 1 ? "" : "s"} due` : "Practice and review"),
    h("span", {}, due.length ? "Varied questions on skills you've learned, mixed across areas." : nd ? `Next review: ${nd.date === localToday() ? "today" : fmtShort(nd.date)} · ${nd.count} skill${nd.count === 1 ? "" : "s"}` : "Starts after your first lesson."));

  const legacy = P.legacyDone();
  const oldNote = legacy.length ? h("p", { class: "note" }, `From the old course you finished ${legacy.length} lesson${legacy.length === 1 ? "" : "s"} (${legacy.map((id) => manifest.entries.find((e) => e.id === id)?.title).filter(Boolean).join(", ")}). They were rewritten, so they don't count as skills; their archived versions and your notes are still `, h("a", { href: `#/learn/archive/${legacy[0]}` }, "here"), ".") : null;

  view.append(...kids(current, reviewBox, skillsBox,
    h("h2", { class: "section-title" }, "Explore"),
    h("nav", { class: "ways", "aria-label": "Learn" },
      [["#/learn/map", "Skill map", "5 areas · 12 units · 96 lessons"], ["#/learn/glossary", "Glossary", "Every term, with where it's taught"],
        ["#/learn/reference", "Reference library", `${Object.keys(index.references).length} of ${manifest.entries.filter((e) => e.reference).length} topics written`],
        ["#/learn/club", "Journal club", `${Object.keys(index.clubs ?? {}).length} session${Object.keys(index.clubs ?? {}).length === 1 ? "" : "s"}`]]
        .map(([href, t, mm]) => h("a", { class: "hook-row", href }, h("span", { class: "t" }, t), h("span", { class: "m" }, icon("next")), h("span", { class: "k" }, mm)))),
    oldNote));
}

/** The skill map: skills by area with their state, or units with their lessons. */
function skillMap(ctx, data) {
  const { view } = ctx;
  const { course, index, specs } = data;
  const recs = P.skillRecords(), fin = finishedSet();
  let mode = sessionStorage.getItem("potd.mapMode") ?? "skills";
  const seg = h("div", { class: "segmented wide", role: "group", "aria-label": "Show" });
  const body = h("div", {});
  const lessonRow = (l) => {
    const written = !!index.lessons[l.id];
    return h("a", { class: "item lesson-row" + (written ? "" : " coming"), href: `#/learn/lesson/${l.id}` },
      h("div", { class: "t" }, fin.has(l.id) ? h("span", { class: "done" }, icon("check"), h("span", { class: "sr-only" }, "Finished: ")) : null, m(l.title), l.case ? h("span", { class: "tag" }, "case") : null),
      h("div", { class: "m" }, [written ? `ready · ${index.lessons[l.id].minutes} min` : "coming", l.skills.map((s) => skillOf(course, s)?.label).join("; ")].join(" · ")));
  };
  const draw = () => {
    seg.replaceChildren(...[["skills", "Skills"], ["units", "Units"]].map(([k, t]) => h("button", { class: "seg", "aria-pressed": String(mode === k), onclick: () => { mode = k; sessionStorage.setItem("potd.mapMode", k); draw(); } }, t)));
    if (mode === "skills") {
      body.replaceChildren(...course.areas.map((a) => {
        const sk = course.skills.filter((s) => s.area === a.id);
        const n = sk.filter((s) => (recs[s.id]?.state ?? "none") !== "none").length;
        return h("details", { class: "unit", open: n > 0 },
          h("summary", {}, h("h3", {}, a.label), h("span", { class: "count" }, `${n}/${sk.length}`)),
          ...sk.map((s) => {
            const teach = lessonsOf(course).filter((l) => l.skills.includes(s.id));
            const first = teach.find((l) => index.lessons[l.id]) ?? teach[0];
            return h("a", { class: "item skill-row", href: `#/learn/lesson/${first.id}` }, h("div", { class: "t" }, s.label, stateChip(recs[s.id]?.state)),
              h("div", { class: "m" }, teach.map((l) => `${l.id.toUpperCase()}${index.lessons[l.id] ? "" : " (coming)"}`).join(" · ")));
          }));
      }));
    } else {
      body.replaceChildren(...course.units.map((u) => {
        const w = u.lessons.filter((l) => index.lessons[l.id]).length;
        return h("details", { class: "unit", open: u.lessons.some((l) => course.pilot.includes(l.id) && !fin.has(l.id) && index.lessons[l.id]) },
          h("summary", {}, h("h3", {}, `${u.n}. ${u.title}`), h("span", { class: "count", "aria-label": `${w} of 8 written` }, `${w}/8`)),
          h("p", { class: "unit-q" }, m(u.question)), ...u.lessons.map(lessonRow));
      }));
    }
  };
  draw();
  view.append(h("p", { class: "track-blurb" }, "Not a strict sequence: each lesson lists its short prerequisites, and any written lesson can be opened."), seg, body);
}

/** Practice: a round of varied review questions from due skills (or, with none due, the least recently reviewed). */
async function practice(ctx, data) {
  const { view } = ctx;
  const items = await loadItems().catch(() => ({}));
  if (!ctx.alive()) return;
  const box = h("div", {});
  view.append(box);
  const areaOf = (s) => skillOf(data.course, s)?.area;
  const draw = (extra = false) => {
    const sched = P.schedule(), d = localToday();
    let queue = reviewQueue(sched, items, areaOf, d, PRACTICE);
    if (!queue.length && extra) {
      const known = Object.keys(sched).filter((s) => items[s]?.length).sort((a, b) => String(sched[a].last ?? "").localeCompare(String(sched[b].last ?? ""))).slice(0, PRACTICE);
      queue = known.map((skill) => ({ skill, item: pickItem(sched[skill], items[skill]) }));
    }
    if (!queue.length) {
      const nd = nextDue(sched, d);
      box.replaceChildren(h("p", { class: "empty" }, Object.keys(sched).length ? "Nothing due. You're caught up." : "Nothing to review yet: skills join the schedule when a lesson introduces them."),
        nd ? h("p", { class: "note" }, `Next review: ${fmtShort(nd.date)} (${nd.count} skill${nd.count === 1 ? "" : "s"}).`) : null,
        h("div", { class: "actions" }, Object.keys(sched).length ? h("button", { class: "btn primary", onclick: () => draw(true) }, "Practice anyway") : null, h("a", { class: "btn", href: "#/learn" }, "Back to Learn")));
      return;
    }
    let left = queue.length, right = 0;
    const count = h("p", { class: "note session-count", role: "status" }, `0 of ${queue.length} answered`);
    const end = h("div", {});
    box.replaceChildren(count, ...queue.map(({ skill, item }, i) => h("div", { class: "practice-item" },
      h("p", { class: "note skill-line" }, h("b", {}, skillOf(data.course, skill)?.label ?? skill), item.kind !== "recall" ? ` · ${item.kind}` : ""),
      reviewItem(item, { label: `Question ${i + 1}`, onDone: (r) => {
        P.reviewed(skill, item, r);
        right += r.ok && !r.hinted ? 1 : 0;
        count.textContent = `${queue.length - --left} of ${queue.length} answered`;
        if (left) return;
        const lesson = item.lesson ?? item.id.split(":")[0];
        announce(`Round done: ${right} of ${queue.length}.`);
        end.replaceChildren(h("p", { class: "result" }, `Round done: ${right} of ${queue.length} without help.`),
          h("p", { class: "note" }, "Missed ones come back tomorrow, with a different question."),
          h("div", { class: "actions" }, h("button", { class: "btn primary", onclick: () => { draw(true); scrollTo(0, 0); } }, "Another round"), h("a", { class: "btn", href: `#/learn/lesson/${lesson}` }, "Revisit the lesson"), h("a", { class: "btn", href: "#/learn" }, "Back to Learn")));
      } }))), end);
  };
  draw();
}

/** The glossary: every term from lessons, reference topics, journal clubs and paper topics, with where it's taught. */
async function glossary(ctx) {
  const { view } = ctx;
  const terms = await loadGlossary().catch(() => []);
  if (!ctx.alive()) return;
  const input = h("input", { class: "field search", type: "search", id: "gl-q", placeholder: `Search ${terms.length} terms`, autocomplete: "off" });
  const list = h("dl", { class: "glossary big" });
  const link = (f) => f.kind === "lesson" ? `#/learn/lesson/${f.id}` : f.kind === "reference" ? `#/learn/ref/${f.id}` : f.kind === "club" ? `#/session/club/${f.id}` : `#/learn/concept/${f.id}`;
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

/** The Reference library: optional topics from the old syllabus, in the new format; written ones first. */
function referenceList(ctx, data) {
  const { view } = ctx;
  const { manifest, index } = data;
  const refs = manifest.entries.filter((e) => e.reference);
  const input = h("input", { class: "field search", type: "search", id: "ref-q", placeholder: "Search topics", autocomplete: "off" });
  const list = h("div", {});
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const hit = refs.filter((e) => !q || `${e.title} ${e.unitTitle}`.toLowerCase().includes(q));
    const written = hit.filter((e) => index.references[e.reference]), later = hit.filter((e) => !index.references[e.reference]);
    const row = (e) => h("a", { class: "item" + (index.references[e.reference] ? "" : " coming"), href: `#/learn/ref/${e.reference}` },
      h("div", { class: "t" }, e.title), h("div", { class: "m" }, [e.track === "ml" ? "ML" : "Biology", e.unitTitle, index.references[e.reference] ? "ready" : "coming"].join(" · ")));
    list.replaceChildren(...kids(written.length ? [h("h2", { class: "section-title month" }, "Ready"), written.map(row)] : null,
      later.length ? [h("h2", { class: "section-title month" }, "Coming, in batches"), later.map(row)] : null));
  };
  input.addEventListener("input", draw);
  view.append(h("p", { class: "track-blurb" }, "Topics that aren't core lessons, kept as short interactive references: a mechanism, a worked example, a check and a glossary."), h("label", { class: "sr-only", for: "ref-q" }, "Search reference topics"), input, list);
  draw();
}

function clubList(ctx, data) {
  const { view } = ctx;
  const clubs = Object.entries(data.index.clubs ?? {}).sort((a, b) => b[1].date.localeCompare(a[1].date));
  const done = P.clubsDone();
  view.append(h("p", { class: "track-blurb" }, "Paper first: predict what would convince you, inspect the evidence, learn the missing idea, critique, and give a one-sentence verdict."),
    clubs.length ? clubs.map(([id, c]) => h("a", { class: "item", href: `#/session/club/${id}` }, h("div", { class: "t" }, done[id] ? h("span", { class: "done" }, icon("check")) : null, m(c.title)), h("div", { class: "m" }, `${fmtShort(c.date)} · ${done[id] ? `done ${fmtShort(done[id])}` : "12 min"}`)))
      : h("p", { class: "empty" }, "No journal clubs yet. One is written when a paper is a strong teaching case."));
}

/** A lesson's own page: everything, interactive, at your pace (the deeper material in a fold); or its spec if not written yet. */
async function lessonPage(ctx, data, id) {
  const { view } = ctx;
  const spec = data.specs.get(id);
  const L = await loadLesson(id);
  if (!ctx.alive()) return;
  const from = oldEntriesFor(data.manifest, id);
  const kicker = h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, `Unit ${spec.unit.n} · ${spec.unit.title}`), L ? h("span", { class: "chip" }, `${L.minutes} min`) : h("span", { class: "chip" }, "coming"));
  const pre = spec.prerequisites.map((p) => data.specs.get(p)).filter(Boolean);
  const preBox = pre.length ? h("details", { class: "fold prereq" }, h("summary", {}, "Before this", h("span", { class: "hint" }, pre.map((p) => p.title).join(" · "))),
    ...pre.map((p) => h("div", { class: "prereq-item" }, h("p", {}, h("b", {}, m(p.title))), h("p", { class: "note" }, m(p.objective)), data.index.lessons[p.id] ? h("a", { class: "link", href: `#/learn/lesson/${p.id}` }, "Open it", icon("next")) : null))) : null;
  const oldBox = from.length ? h("details", { class: "fold" }, h("summary", {}, "From the old course", h("span", { class: "hint" }, `${from.length} topic${from.length === 1 ? "" : "s"}`)),
    h("ul", { class: "plain" }, from.map((e) => h("li", {}, e.title, " · ", e.disposition === "rewritten" ? "rewritten as this lesson" : "merged into it", e.written ? [" · ", h("a", { href: `#/learn/archive/${e.id}` }, "archived version")] : null, e.reference ? [" · ", h("a", { href: `#/learn/ref/${e.reference}` }, "reference topic")] : null)))) : null;
  if (!L) {
    view.append(...kids(kicker, h("h2", { class: "title" }, m(spec.title)), h("p", { class: "tldr" }, m(spec.question)),
      h("p", {}, h("b", {}, "You'll be able to: "), m(spec.objective)),
      h("p", { class: "note" }, "Not written yet. Lessons are written in batches and appear here (and in your morning session) once they pass the checks."),
      preBox, oldBox));
    return;
  }
  const href = `#/learn/lesson/${id}`, meta = { title: L.title, venue: `Unit ${spec.unit.n}`, date: null, kind: "lesson" };
  const notes = notesBox(href, meta);
  const lookup = await termLookup(L.glossary);
  const answers = {};
  const onAnswer = (k, a, b) => {
    answers[k] = a;
    if (b.type === "workedExample") P.introduce(L.skills);
    else if (b.type === "fadedExample") P.attempt(L.skills, { item: `${L.id}:faded`, ok: a.ok, hinted: a.hinted, independent: !P.finished()[L.id] });
    else if (b.type === "check" && !a.ok) P.recordMiss(L.id, b.misconception);
  };
  const core = L.blocks.map((b, i) => (b.deep ? null : block(b, i, { key: `${id}:page`, glossary: lookup, answers, onAnswer })));
  const deep = L.blocks.map((b, i) => (b.deep ? block(b, i, { key: `${id}:page`, glossary: lookup, answers, onAnswer }) : null)).filter(Boolean);
  const body = h("div", { class: "lesson-body" },
    h("section", { class: "block opening" }, h("p", { class: "lede" }, ...inline(L.opening.scenario)),
      L.opening.data ? block({ type: "diagram", template: "table", data: L.opening.data, caption: L.opening.data.illustrative ? "Illustrative numbers." : `Data: ${L.opening.data.source}`, alt: "The opening numbers." }, 0, { key: id }) : null,
      choice(L.opening.prediction, { key: `${id}:predict`, label: "Predict first" })),
    ...core.filter(Boolean),
    deep.length ? h("details", { class: "fold deeper" }, h("summary", {}, "Go deeper", h("span", { class: "hint" }, "mechanism, data, code")), ...deep) : null,
    transfer(L.transfer, { key: `${id}:page`, onAnswer: (a) => P.attempt(L.skills, { item: `${L.id}:transfer`, ok: a.ok, hinted: !!a.hinted, independent: true }) }),
    applyToWork(L.applyToWork, { saved: P.notebook().checks.some((c) => c.from === L.id), onSave: (text) => { P.saveCheck(text, L.id, L.title); toast("Saved to Library → Notebook."); } }),
    teachBack(L.teachBack, { prior: null, onSave: (r) => { if (r.text) P.saveEntry({ kind: "teachBack", ref: L.id, title: L.title, prompt: L.teachBack.prompt, text: r.text, rating: `${r.points.length}/${L.teachBack.essentialPoints.length}` }); } }),
    h("h3", { class: "section-title" }, "Glossary"), glossaryList(L.glossary),
    h("h3", { class: "section-title" }, "Sources"), sourceList(L.sources));
  view.append(...kids(kicker, h("h2", { class: "title" }, m(L.title)), h("p", { class: "tldr" }, m(L.question)),
    h("p", { class: "objective" }, h("b", {}, "You'll be able to: "), m(L.objective)),
    h("p", { class: "chips" }, L.skills.map((s) => h("span", { class: "chip" }, skillOf(data.course, s)?.label, " · ", STATE_LABEL[P.skillRecords()[s]?.state ?? "none"]))),
    preBox, body, notes.el, oldBox,
    h("p", { class: "note" }, `Written with ${[...new Set(Object.values(L.meta?.models ?? {}))].join(" and ") || "AI"} from a hand-made brief, then checked: the schema, every worked number recomputed (${L.meta?.numeric?.checked ?? 0}), a scientific critique${L.meta?.critique?.repaired ? " and a repair" : ""}${L.meta?.review ? `, and an editorial read (${L.meta.review})` : ""}. Check the sources for anything important.`)));
  enableHighlights(body, href, meta, notes.redraw);
}

/** A reference topic, or what it will cover. */
async function referencePage(ctx, data, id) {
  const { view } = ctx;
  const entry = data.manifest.entries.find((e) => e.reference === id);
  if (!entry) { view.append(h("p", { class: "empty" }, "There's no such topic.")); return; }
  const R = await loadReference(id);
  if (!ctx.alive()) return;
  const related = [entry.target, entry.related].filter(Boolean).map((x) => data.specs.get(x)).filter(Boolean);
  const relBox = related.length ? [h("h3", { class: "section-title" }, "Core lesson"), related.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` }, h("div", { class: "t" }, m(l.title)), h("div", { class: "m" }, data.index.lessons[l.id] ? "ready" : "coming")))] : null;
  const kicker = h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, "Reference"), h("span", { class: "chip" }, entry.unitTitle));
  if (!R) {
    view.append(...kids(kicker, h("h2", { class: "title" }, entry.title), h("p", { class: "tldr" }, entry.focus),
      h("p", { class: "note" }, "Not written yet: reference topics are written in batches after the core lessons."),
      entry.written ? h("p", {}, h("a", { class: "link", href: `#/learn/archive/${entry.id}` }, "Read the archived version from the old course", icon("next"))) : null, relBox));
    return;
  }
  const lookup = await termLookup(R.glossary);
  view.append(...kids(kicker, h("h2", { class: "title" }, R.title), h("p", { class: "tldr" }, ...inline(R.summary)),
    h("div", { class: "lesson-body" }, R.blocks.map((b, i) => block(b, i, { key: id, glossary: lookup }))),
    h("h3", { class: "section-title" }, "Glossary"), glossaryList(R.glossary),
    R.sources.length ? [h("h3", { class: "section-title" }, "Sources"), sourceList(R.sources)] : null, relBox,
    entry.written ? h("p", { class: "note" }, h("a", { href: `#/learn/archive/${entry.id}` }, "The archived version from the old course")) : null));
}

/** An old written lesson, read-only, with where its topic went. */
async function archivePage(ctx, data, oldId) {
  const { view } = ctx;
  const entry = data.manifest.entries.find((e) => e.id === oldId);
  let L = null;
  try { L = await getJSON(`data/learn/${oldId}.json`); } catch { /* not written */ }
  if (!ctx.alive()) return;
  if (!entry) { view.append(h("p", { class: "empty" }, "There's no such lesson.")); return; }
  const now = entry.target ? data.specs.get(entry.target) : null;
  const banner = h("div", { class: "warn archive-banner" }, h("p", {}, h("b", {}, "Archived. "), "This lesson is from the old two-track course and is no longer maintained."),
    h("p", {}, now ? ["Its topic is now ", entry.disposition === "rewritten" ? "the core lesson " : "part of the core lesson ", h("a", { href: `#/learn/lesson/${now.id}` }, now.title), entry.reference ? [", with details in the ", h("a", { href: `#/learn/ref/${entry.reference}` }, "Reference library")] : null, "."]
      : ["Its topic is in the ", h("a", { href: `#/learn/ref/${entry.reference}` }, "Reference library"), "."]));
  const href = `#/learn/archive/${oldId}`, notes = notesBox(href, { title: entry.title, venue: "Archived lesson", date: null, kind: "lesson" });
  if (!L?.sections) { view.append(banner, h("h2", { class: "title" }, entry.title), h("p", { class: "tldr" }, entry.focus), notes.el); return; }
  view.append(banner, h("h2", { class: "title" }, L.title),
    h("div", { class: "lesson-body archived" }, h("p", { class: "tldr" }, ...inline(L.summary)), ...L.sections.flatMap((s) => [h("h3", { class: "lesson-h" }, s.heading), ...rich(s.body)])),
    notes.el);
}

/** A paper topic: its definition, the core lessons that teach it, and papers about it. */
async function conceptPage(ctx, data, id) {
  const { view } = ctx;
  const c = conceptById(id);
  if (!c) { view.append(h("p", { class: "empty" }, "There's no such concept.")); return; }
  const lessons = lessonsOf(data.course).filter((l) => l.concepts?.includes(id)).sort((a, b) => Number(!data.index.lessons[a.id]) - Number(!data.index.lessons[b.id])).slice(0, 6);
  let papers = [];
  try { papers = (await loadArchive()).filter((p) => (p.tags ?? topicTags(p).map((t) => t.id)).includes(id)).slice(0, 8); } catch { /* offline */ }
  if (!ctx.alive()) return;
  view.append(...kids(h("p", { class: "chips kicker" }, h("span", { class: "chip venue" }, KIND_LABEL[c.kind])),
    h("h2", { class: "title" }, c.label[0].toUpperCase() + c.label.slice(1)), h("p", { class: "tldr" }, c.def),
    h("h3", { class: "section-title" }, "Lessons"),
    lessons.length ? lessons.map((l) => h("a", { class: "item", href: `#/learn/lesson/${l.id}` }, h("div", { class: "t" }, m(l.title)), h("div", { class: "m" }, data.index.lessons[l.id] ? "ready" : "coming"))) : h("p", { class: "note" }, "No core lesson covers this one directly."),
    h("h3", { class: "section-title" }, "Papers"),
    papers.length ? papers.map((p) => h("a", { class: "item", href: `#/day/${p.date}${p.also == null ? "" : `/${p.also}`}` }, h("div", { class: "t" }, p.title), h("div", { class: "m" }, [fmtShort(p.date), p.venue].join(" · ")))) : h("p", { class: "note" }, "No papers on this yet.")));
}
