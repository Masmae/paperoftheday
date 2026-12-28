// Spaced review, with no DOM (shared by Learn and the tests). A card is one quiz question you've
// answered: { q, box, due, missed? }. Right answers move it up a box (it comes back later each time);
// a miss sends it back to box 0, due tomorrow. Days are YYYY-MM-DD on this device's calendar.

export const INTERVALS = [1, 3, 7, 16, 35, 90];      // days until the next review, by box
export const SESSION = 5;                             // questions per review session

/** `date` plus `n` days, as YYYY-MM-DD. */
export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The card after an answer on `today`. */
export function gradeCard(card, q, right, today) {
  const box = right ? Math.min(INTERVALS.length - 1, (card?.box ?? 0) + 1) : 0;
  return { q, box, due: addDays(today, right ? INTERVALS[box] : 1), missed: !right, last: today };
}

const lessonOf = (id) => String(id).split("#")[0];

/**
 * The next review session from all cards ({ id → card }): up to `size` due cards, missed ones
 * first, then the most overdue, then the least learned. At most two questions from one lesson
 * while others are due, so a session isn't one lesson over again. Deterministic.
 * Returns { session: [[id, card]], due (all due today), nextDue: { date, count } | null }.
 */
export function reviewSession(cards, today, size = SESSION) {
  const all = Object.entries(cards ?? {}).filter(([, c]) => c?.q && c.due);
  const due = all.filter(([, c]) => c.due <= today)
    .sort(([a, x], [b, y]) => Number(!!y.missed) - Number(!!x.missed) || x.due.localeCompare(y.due) || x.box - y.box || a.localeCompare(b));
  const session = [], perLesson = new Map(), held = [];
  for (const e of due) {
    if (session.length >= size) break;
    const l = lessonOf(e[0]), n = perLesson.get(l) ?? 0;
    if (n >= 2) { held.push(e); continue; }
    perLesson.set(l, n + 1);
    session.push(e);
  }
  for (const e of held) { if (session.length >= size) break; session.push(e); }
  const later = all.filter(([, c]) => c.due > today).map(([, c]) => c.due).sort();
  const nextDue = later.length ? { date: later[0], count: later.filter((d) => d === later[0]).length } : null;
  return { session, due: due.length, nextDue };
}
