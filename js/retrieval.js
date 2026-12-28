// Spaced retrieval of skills, with no DOM (shared by Learn, Today and the tests). What's scheduled
// is a skill, not a question: each review picks one of the skill's varied review items (written
// with the lesson), preferring items you haven't seen, a different kind from last time, and now
// and then a transfer question. Only review items are scheduled, never a lesson's inline checks.
// Days are YYYY-MM-DD on this device's calendar.
//
// Schedule: { [skill]: { box, due, last?, missed?, n, lastKind?, seen: { [itemId]: day } } }

export const INTERVALS = [1, 3, 7, 16, 35, 90];      // days until the next review, by box
export const MORNING = 2;                             // recall questions in a morning session (about 90 seconds)
export const PRACTICE = 5;                            // questions in an extra practice round
export const BACKLOG = 12;                            // due skills beyond which a morning reviews instead of adding a lesson
const TRANSFERISH = new Set(["transfer", "diagnose", "critique"]);

/** `date` plus `n` days, as YYYY-MM-DD. */
export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Whole days from `a` to `b` (YYYY-MM-DD). */
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/** A skill joins the schedule when it's introduced: first review tomorrow. Keeps an existing entry. */
export const enroll = (entry, today) => entry ?? { box: 0, due: addDays(today, 1), n: 0, seen: {} };

/**
 * The entry after one review on `today`. Right without a hint moves up a box; right with a hint
 * stays in its box (it isn't independent recall) and comes back in a day; wrong goes back to box 0,
 * due tomorrow, and is marked missed (missed skills come first).
 */
export function grade(entry, item, { ok, hinted = false }, today) {
  const e = { ...enroll(entry, today), seen: { ...(entry?.seen ?? {}), [item.id]: today }, n: (entry?.n ?? 0) + 1, last: today, lastKind: item.kind };
  if (ok && !hinted) { e.box = Math.min(INTERVALS.length - 1, (entry?.box ?? 0) + 1); e.due = addDays(today, INTERVALS[e.box]); e.missed = false; }
  else if (ok) { e.box = entry?.box ?? 0; e.due = addDays(today, 1); e.missed = false; }
  else { e.box = 0; e.due = addDays(today, 1); e.missed = true; }
  return e;
}

/**
 * The item to ask for a skill: never-seen items first; every third review (and from box 2 on) a
 * transfer-like item; not the kind asked last time; then the least recently seen.
 * Deterministic (ties go to the item id).
 */
export function pickItem(entry, items) {
  if (!items?.length) return null;
  const seen = entry?.seen ?? {};
  const wantTransfer = (entry?.n ?? 0) % 3 === 2 || (entry?.box ?? 0) >= 2;
  const score = (it) => [
    seen[it.id] ? 1 : 0,                                                                         // unseen first
    wantTransfer && !TRANSFERISH.has(it.kind) && items.some((x) => TRANSFERISH.has(x.kind)) ? 1 : 0, // a transfer when it's time
    it.kind === entry?.lastKind && items.some((x) => x.kind !== entry.lastKind) ? 1 : 0,           // not the same kind twice
    seen[it.id] ?? "",                                                                           // then least recently seen
  ];
  return [...items].sort((a, b) => {
    const x = score(a), y = score(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return a.id.localeCompare(b.id);
  })[0];
}

/** Skills due on `today`: missed first, then the most overdue, then the least learned. */
export function dueSkills(schedule, today) {
  return Object.entries(schedule ?? {}).filter(([, e]) => e?.due && e.due <= today)
    .sort(([a, x], [b, y]) => Number(!!y.missed) - Number(!!x.missed) || x.due.localeCompare(y.due) || x.box - y.box || a.localeCompare(b))
    .map(([skill]) => skill);
}

/**
 * A review round: up to `size` [{ skill, item }] from due skills, interleaving areas (the next
 * question comes from a different area than the last one whenever a due skill allows it).
 * `items` is { skill → [review items] }; `areaOf(skill)` gives its area. Skills without items are skipped.
 */
export function reviewQueue(schedule, items, areaOf, today, size = PRACTICE) {
  const due = dueSkills(schedule, today).filter((s) => items[s]?.length);
  const out = [];
  let lastArea = null;
  while (out.length < size && due.length) {
    let i = due.findIndex((s) => areaOf(s) !== lastArea);
    if (i < 0) i = 0;
    const [skill] = due.splice(i, 1);
    out.push({ skill, item: pickItem(schedule[skill], items[skill]) });
    lastArea = areaOf(skill);
  }
  return out;
}

/** The next review date and how many skills fall due on it, or null. */
export function nextDue(schedule, today) {
  const later = Object.values(schedule ?? {}).map((e) => e?.due).filter((d) => d && d > today).sort();
  return later.length ? { date: later[0], count: later.filter((d) => d === later[0]).length } : null;
}
