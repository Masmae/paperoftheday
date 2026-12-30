// Your learning, kept only in this browser (never in the public data/me.json): which lessons you've
// opened and read, your answers, the spaced-review schedule, and your research notebook (ideas, plus
// the research checks and writing from the December 2026 course). Backed up with Settings → Data.
import { store, localToday } from "./dom.js";
import { enroll, grade } from "./retrieval.js";

// ---- lessons

/** { id → { opened?, read?, from? } } (from: "v1" = read in the first syllabus, before the rewrite). */
export const chapters = () => store.get("chapters", {});
export const readSet = () => new Set(Object.entries(chapters()).filter(([, c]) => c?.read).map(([id]) => id));
export function opened(id) {
  const all = chapters();
  all[id] = { ...all[id], opened: all[id]?.opened ?? localToday() };
  store.set("chapters", all);
}
/** Marks a lesson read (or not) and puts its review prompts on the schedule from tomorrow. */
export function setRead(id, on) {
  const all = chapters();
  all[id] = { ...all[id], read: on ? localToday() : null };
  if (!on) delete all[id].from;
  store.set("chapters", all);
  if (on) { const sched = schedule(); sched[id] = enroll(sched[id], localToday()); store.set("retrieval", sched); }
}
export const lastTrack = () => store.get("lastTrack", "bio");
export const setLastTrack = (t) => store.set("lastTrack", t);
/** The lesson of a track you marked read last (the latest day; the later entry within a day), or null: "next" carries on from it. */
export function lastLesson(track) {
  let last = null;
  for (const [id, c] of Object.entries(chapters())) if (c.read && id.startsWith(track) && c.read >= (last?.read ?? "")) last = { id, read: c.read };
  return last?.id ?? null;
}

/** Answers to a lesson's questions, so a revisit shows what you chose: { lessonId → { key → { choice } } }. */
export const answersFor = (id) => store.get("answers", {})[id] ?? {};
export function saveAnswer(id, key, a) {
  const all = store.get("answers", {});
  all[id] = { ...all[id], [key]: a };
  store.set("answers", all);
}

/** Methods notes (the December 2026 course) you finished: { id → day }. */
export const finished = () => store.get("finished", {});
export function markFinished(id) { store.set("finished", { ...finished(), [id]: localToday() }); }

// ---- spaced review

/** { key → entry } (js/retrieval.js); a key is a lesson id, or a skill of a Methods note. */
export const schedule = () => store.get("retrieval", {});
export function reviewed(key, item, { ok, hinted = false }) {
  const sched = schedule();
  sched[key] = grade(sched[key], item, { ok, hinted }, localToday());
  store.set("retrieval", sched);
}

// ---- notebook

/**
 * Ideas: [{ id, text, explain?, distinguish?, papers?, tags: [], from?: { kind, href, title }, at, updated }].
 * Newest first. `explain`, `distinguish` and `papers` answer "What might explain this?", "What
 * could distinguish the explanations?" and "Relevant papers".
 */
export const ideas = () => store.get("ideas", []);
export const ideaFrom = (href, text) => ideas().find((x) => x.from?.href === href && x.text === text) ?? null;
export function addIdea({ text, from = null, tags = [], explain = "", distinguish = "", papers = "" }) {
  const list = ideas();
  const now = new Date().toISOString();
  const idea = { id: `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text: text.trim(), explain, distinguish, papers, tags, from, at: localToday(), updated: now };
  store.set("ideas", [idea, ...list]);
  return idea;
}
export function updateIdea(id, patch) {
  const list = ideas();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return null;
  list[i] = { ...list[i], ...patch, updated: new Date().toISOString() };
  store.set("ideas", list);
  return list[i];
}
export function removeIdea(id) { store.set("ideas", ideas().filter((x) => x.id !== id)); }

/** The December 2026 course's notebook: research checks and what you wrote. Kept and shown, no longer added to. */
export const notebook = () => ({ checks: [], entries: [], ...store.get("notebook", {}) });
export function toggleCheck(id, done) {
  const n = notebook();
  const c = n.checks.find((x) => x.id === id);
  if (c) { c.done = done ? localToday() : null; store.set("notebook", n); }
}
export function removeCheck(id) { const n = notebook(); n.checks = n.checks.filter((c) => c.id !== id); store.set("notebook", n); }
