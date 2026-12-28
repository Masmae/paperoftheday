// Which lessons the daily run writes ahead (scripts/learn.mjs), kept apart so it can be tested.

/**
 * The lessons of one track to write next, as ids: the `ahead` lessons starting at your place in the
 * course (the first unfinished lesson), and the `ahead` lessons right after each finished one, that
 * aren't written yet. Never everything up to the furthest finished lesson: finishing one far ahead
 * (say, a lesson opened from a paper) adds only the few after it, not the whole gap before it.
 * Your place in the course comes first, then the rest in course order.
 *
 * `order` is the track's lesson ids in course order; `done` and `written` are Sets of ids.
 */
export function lessonsToWrite(order, done, written, ahead = 3) {
  const first = order.findIndex((id) => !done.has(id));
  if (first < 0) return [];
  const pick = new Set();
  const add = (from, to) => { for (let i = Math.max(0, from); i < Math.min(order.length, to); i++) if (!written.has(order[i]) && !done.has(order[i])) pick.add(i); };
  add(first, first + ahead);
  const main = [...pick];
  pick.clear();
  order.forEach((id, i) => { if (done.has(id)) add(i + 1, i + 1 + ahead); });
  const rest = [...pick].filter((i) => !main.includes(i)).sort((a, b) => a - b);
  return [...main, ...rest].map((i) => order[i]);
}
