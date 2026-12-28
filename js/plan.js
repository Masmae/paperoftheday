// What a morning session contains, with no DOM (shared by Today, the session page and the tests).
//
// A session is a list of steps, each with a stable key, so an interruption resumes at the same
// step with the same answers. Three lengths:
//   5 min   two recalls and one fresh application of a skill you've learned
//   12 min  recall, prediction, mechanism, worked example, checks, faded example, today's evidence, explain-back
//   20 min  the 12 plus the deeper material (mechanism, code), a transfer case, applying it to your work, a critique
// With too many reviews due, the morning reviews instead of adding a new lesson.
import { MORNING, BACKLOG, addDays } from "./retrieval.js";

export const MODES = [5, 12, 20];
export const DEFAULT_MODE = 12;

/** Steps for the lesson's blocks: consecutive explanations and diagrams form one "learn" step. */
function blockSteps(lesson, deep) {
  const steps = [];
  let group = null;
  (lesson.blocks ?? []).forEach((b, i) => {
    if (b.deep && !deep) return;
    const kind = b.deep ? "deep" : b.type === "check" ? "check" : b.type === "workedExample" ? "worked" : b.type === "fadedExample" ? "faded" : b.type === "code" ? "deep" : "learn";
    if (kind === "learn" || (kind === "deep" && b.type !== "code")) {
      if (group && group.kind === kind) { group.blocks.push(i); return; }
      group = { key: `${kind}:${i}`, kind, blocks: [i] };
      steps.push(group);
      return;
    }
    group = null;
    steps.push({ key: `${kind}:${i}`, kind, blocks: [i] });
  });
  return steps;
}

/**
 * Plans a session.
 *   mode        5 | 12 | 20
 *   lesson      the next lesson (a published lesson file) or null
 *   recall      [{ skill, item }] due reviews, best first
 *   application { skill, item } an apply/transfer item from a learned skill, or null
 *   paper       { href, title, question, lookFor? } an evidence question on a paper, or null
 *   backlog     how many skills are due
 * Returns { kind: "lesson" | "review" | "taste", mode, lessonId, version, steps }.
 */
export function planSession({ mode = DEFAULT_MODE, lesson = null, recall = [], application = null, paper = null, backlog = 0 }) {
  const rec = (n) => recall.slice(0, n).map((r, i) => ({ key: `recall:${i}`, kind: "recall", skill: r.skill, item: r.item.id }));
  const app = application ? [{ key: "apply-item", kind: "recall", skill: application.skill, item: application.item.id, application: true }] : [];
  const base = { mode, lessonId: lesson?.id ?? null, version: lesson?.version ?? null };

  // Too much is due (or nothing new is ready): a review morning, no new lesson.
  if ((backlog > BACKLOG && mode !== 20) || !lesson) {
    const n = mode === 5 ? 2 : mode === 12 ? 5 : 7;
    const steps = [...rec(n), ...app];
    if (steps.length) return { ...base, kind: "review", lessonId: null, version: null, steps: [...steps, { key: "finish", kind: "finish" }] };
    if (!lesson) return { ...base, kind: "review", lessonId: null, version: null, steps: [] };
  }

  if (mode === 5) {
    const steps = [...rec(MORNING), ...app];
    // Nothing learned yet: a taste of the next lesson (its prediction, first explanation and first check).
    if (!app.length) {
      const all = blockSteps(lesson, false);
      const first = all.find((s) => s.kind === "learn"), check = all.find((s) => s.kind === "check");
      return { ...base, kind: "taste", steps: [...steps, { key: "predict", kind: "predict" }, ...[first, check].filter(Boolean), { key: "finish", kind: "finish" }] };
    }
    return { ...base, kind: "review", lessonId: null, version: null, steps: [...steps, { key: "finish", kind: "finish" }] };
  }

  const deep = mode === 20;
  const steps = [
    ...rec(MORNING),
    { key: "predict", kind: "predict" },
    ...blockSteps(lesson, deep),
    ...(paper ? [{ key: "evidence", kind: "evidence", paper }] : []),
    ...(deep ? [{ key: "transfer", kind: "transfer" }, { key: "apply", kind: "apply" }] : []),
    { key: "teachBack", kind: "teachBack" },
    { key: "finish", kind: "finish" },
  ];
  return { ...base, kind: "lesson", steps };
}

/** A journal-club session: paper first. */
export const planClub = (club) => ({
  kind: "club", mode: 12, clubId: club.id, version: club.version ?? 1,
  steps: ["predict", "evidence", "primer", "critique", "verdict", "finish"].map((k) => ({ key: k, kind: `club-${k}` })),
});

/**
 * The session to show today: the saved one if it's from today, unfinished, and still matches its
 * lesson's version; otherwise a fresh plan from `build()`. Returns { plan, at, answers, day, done }.
 */
export function currentSession(saved, today, build, versions = {}) {
  const id = saved?.plan?.lessonId ?? saved?.plan?.clubId;
  const sameVersion = !id || versions[id] == null || versions[id] === saved.plan.version;
  if (saved && saved.day === today && !saved.done && saved.plan?.steps?.length && sameVersion) return saved;
  return { day: today, plan: build(), at: 0, answers: {}, done: false };
}

/** Moves a saved session to step `at`, recording `answer` for the current step. Returns a copy. */
export function advance(state, answer, to = state.at + 1) {
  const key = state.plan.steps[state.at]?.key;
  const answers = answer === undefined || !key ? state.answers : { ...state.answers, [key]: answer };
  const at = Math.min(Math.max(0, to), state.plan.steps.length - 1);
  return { ...state, answers, at, done: state.plan.steps[at]?.kind === "finish" || state.done };
}

/**
 * The next lesson to study: the pilot order first, then the curriculum order; the first published
 * lesson you haven't finished. `published` is a Set of lesson ids, `finished` a Set too.
 */
export function nextLesson(course, published, finished) {
  const order = [...(course.pilot ?? []), ...course.units.flatMap((u) => u.lessons.map((l) => l.id))];
  for (const id of order) if (published.has(id) && !finished.has(id)) return id;
  return null;
}

/**
 * Whether to offer a journal-club session today: when today's paper has a strong one, or when you
 * haven't done one for 6 days and a recent one (last 14 days) is waiting. `clubs` is the index
 * { id → { date, teachingValue } }, `done` { id → day }. Returns the club id or null.
 */
export function offerClub(clubs, today, done = {}) {
  const list = Object.entries(clubs ?? {}).map(([id, c]) => ({ id, ...c })).filter((c) => !done[c.id]);
  const todays = list.find((c) => c.date === today && (c.teachingValue ?? 0) >= 4);
  if (todays) return todays.id;
  const last = Object.values(done).sort().at(-1);
  if (last && last > addDays(today, -6)) return null;
  const recent = list.filter((c) => c.date <= today && c.date >= addDays(today, -14)).sort((a, b) => b.date.localeCompare(a.date) || (b.teachingValue ?? 0) - (a.teachingValue ?? 0));
  return recent[0]?.id ?? null;
}

/**
 * A paper to read evidence from: today's pick if it shares a concept with the lesson, else the most
 * recent summarized paper in the archive that does. `papers` are archive rows ({ date, also, tags,
 * summary }), newest first. Returns the row or null.
 */
export function paperFor(lesson, papers, todayDate = null) {
  const want = new Set(lesson?.concepts ?? []);
  if (!want.size) return null;
  const hit = (p) => p.summary && (p.tags ?? []).some((t) => want.has(t));
  const today = papers.find((p) => p.date === todayDate && p.also == null && hit(p));
  return today ?? papers.find(hit) ?? null;
}
