// Skill states, with no DOM. Finishing a lesson doesn't mean mastering its skills: each skill moves
// through four states on evidence.
//
//   Introduced   you went through the explanation and the worked example
//   Practicing   you attempted an independent problem (a faded example, a transfer, a review item)
//   Understood   you solved an unseen application without hints
//   Retained     you solved a different item again, unaided, at least RETAIN_DELAY days later
//
// A wrong answer never blocks anything: it's feedback and a sooner review. A retained skill that you
// miss goes back to understood (and has to be shown again after the delay).
//
// Record: { state, at: { introduced?, practicing?, understood?, retained? }, by: [item ids that earned
// understood], log: [{ d, item, ok, hinted, independent }] (last 30) }.
import { daysBetween } from "./retrieval.js";

export const STATES = ["none", "introduced", "practicing", "understood", "retained"];
export const STATE_LABEL = { none: "Not started", introduced: "Introduced", practicing: "Practicing", understood: "Understood", retained: "Retained" };
export const RETAIN_DELAY = 3;
const rank = (s) => STATES.indexOf(s ?? "none");

/**
 * The record after an event on `today`:
 *   { type: "introduced" }
 *   { type: "attempt", item, ok, hinted, independent }   independent: an unseen application (not an inline check)
 */
export function applyEvent(rec, ev, today) {
  const r = { state: "none", at: {}, by: [], log: [], ...rec };
  r.at = { ...r.at }; r.by = [...r.by]; r.log = [...r.log];
  const to = (state) => { r.state = state; r.at[state] = today; };
  if (ev.type === "introduced") {
    if (rank(r.state) < rank("introduced")) to("introduced");
    return r;
  }
  if (ev.type !== "attempt") return r;
  r.log = [...r.log, { d: today, item: ev.item ?? null, ok: !!ev.ok, hinted: !!ev.hinted, independent: !!ev.independent }].slice(-30);
  if (!ev.independent) return r;                         // inline checks are feedback, not evidence of mastery
  if (rank(r.state) < rank("practicing")) to("practicing");
  const unaided = ev.ok && !ev.hinted;
  if (!ev.ok && r.state === "retained") { to("understood"); r.by = ev.item ? [ev.item] : []; return r; }
  if (unaided && r.state === "practicing") { to("understood"); if (ev.item) r.by.push(ev.item); return r; }
  if (unaided && r.state === "understood" && daysBetween(r.at.understood, today) >= RETAIN_DELAY && ev.item && !r.by.includes(ev.item)) to("retained");
  return r;
}

/** Counts of skills by state, for a summary line: { introduced, practicing, understood, retained }. */
export function stateCounts(records, skills) {
  const out = { introduced: 0, practicing: 0, understood: 0, retained: 0 };
  for (const s of skills) { const st = records[s]?.state; if (st && st !== "none") out[st]++; }
  return out;
}

/** Skills you're still confusing: the most recent independent attempts include a miss. */
export function struggling(records) {
  return Object.entries(records ?? {}).filter(([, r]) => {
    const recent = (r.log ?? []).filter((x) => x.independent).slice(-3);
    return recent.length && recent.some((x) => !x.ok);
  }).map(([s]) => s);
}
