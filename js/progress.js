// Your learning, kept only in this browser (never in the public data/me.json): skill states, the
// retrieval schedule, finished lessons, today's session, misconceptions and your research notebook
// (research checks, explanations, evidence answers, verdicts). Backed up with Settings → Data.
import { store, localToday } from "./dom.js";
import { applyEvent } from "./mastery.js";
import { enroll, grade } from "./retrieval.js";
import { DEFAULT_MODE } from "./plan.js";

export const skillRecords = () => store.get("skills", {});
export const schedule = () => store.get("retrieval", {});
export const finished = () => store.get("finished", {});
export const mode = () => store.get("sessionMode", DEFAULT_MODE);
export const setMode = (m) => store.set("sessionMode", m);

/** Skills met in an explanation and a worked example: Introduced, and on the review schedule from tomorrow. */
export function introduce(skills) {
  const recs = skillRecords(), sched = schedule(), d = localToday();
  for (const s of skills) { recs[s] = applyEvent(recs[s], { type: "introduced" }, d); sched[s] = enroll(sched[s], d); }
  store.set("skills", recs);
  store.set("retrieval", sched);
}

/** An attempt that counts toward skills (independent: an unseen application, not an inline check). */
export function attempt(skills, { item = null, ok, hinted = false, independent }) {
  const recs = skillRecords(), d = localToday();
  for (const s of skills) recs[s] = applyEvent(recs[s], { type: "attempt", item, ok, hinted, independent }, d);
  store.set("skills", recs);
}

/** A review answer: reschedules the skill, and counts as independent evidence the first time an item is seen. */
export function reviewed(skill, item, { ok, hinted = false }) {
  const sched = schedule(), d = localToday();
  const unseen = !sched[skill]?.seen?.[item.id];
  sched[skill] = grade(sched[skill], item, { ok, hinted }, d);
  store.set("retrieval", sched);
  attempt([skill], { item: item.id, ok, hinted, independent: unseen });
}

export function markFinished(lessonId) { store.set("finished", { ...finished(), [lessonId]: localToday() }); }

/** A wrong answer on a check: the misconception it targets (for "what you're still confusing"). */
export function recordMiss(where, misconception) {
  if (!misconception) return;
  const list = store.get("misses", []);
  list.push({ d: localToday(), where, text: misconception });
  store.set("misses", list.slice(-150));
}
export const misses = () => store.get("misses", []);

// ---- research notebook

/** { checks: [{ id, text, from, title, at, done? }], entries: [{ id, kind, ref, title, prompt, text, at, rating? }] } */
export const notebook = () => ({ checks: [], entries: [], ...store.get("notebook", {}) });
const saveNotebook = (n) => store.set("notebook", n);

/** Saves a research check (once per source); returns whether it's new. */
export function saveCheck(text, from, title) {
  const n = notebook();
  if (n.checks.some((c) => c.from === from && c.text === text)) return false;
  n.checks.unshift({ id: `${from}:${Date.now()}`, text, from, title, at: localToday() });
  saveNotebook(n);
  return true;
}
export function toggleCheck(id, done) {
  const n = notebook();
  const c = n.checks.find((x) => x.id === id);
  if (c) { c.done = done ? localToday() : null; saveNotebook(n); }
}
export function removeCheck(id) { const n = notebook(); n.checks = n.checks.filter((c) => c.id !== id); saveNotebook(n); }

/** Something you wrote (an explanation, an evidence answer, a verdict): one entry per kind and source, updated in place. */
export function saveEntry({ kind, ref, title, prompt, text, rating = null }) {
  const n = notebook();
  const id = `${kind}:${ref}`;
  const e = { id, kind, ref, title, prompt, text, rating, at: localToday() };
  const i = n.entries.findIndex((x) => x.id === id);
  if (i >= 0) n.entries[i] = { ...n.entries[i], ...e }; else n.entries.unshift(e);
  saveNotebook(n);
}
export const entryFor = (kind, ref) => notebook().entries.find((e) => e.id === `${kind}:${ref}`) ?? null;

// ---- sessions

export const savedSession = () => store.get("session", null);
export const saveSession = (s) => store.set("session", s);
export const clubState = (id) => store.get("clubs", {})[id] ?? null;
export function saveClub(id, s) { store.set("clubs", { ...store.get("clubs", {}), [id]: s }); }
export const clubsDone = () => store.get("clubLog", {});
export function markClubDone(id) { store.set("clubLog", { ...clubsDone(), [id]: localToday() }); }
/** One line per day you did a session: { day → { kind, mode, lessonId, at } }. */
export function logSession(entry) { store.set("sessionLog", { ...store.get("sessionLog", {}), [localToday()]: { ...entry, at: new Date().toISOString() } }); }
export const sessionLog = () => store.get("sessionLog", {});

/** Lessons you finished in the old two-track course (history only; see js/course.js migrate). */
export const legacyDone = () => store.get("legacy", {})?.done ?? [];
