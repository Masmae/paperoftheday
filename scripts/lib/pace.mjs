// How many lessons to write today, for any provider. A provider reports meters, each { name, used
// (percent), share (percent of the month's allowance this limit covers), resetsAt }; the "month"
// meter is required. The rest of the month's allowance, minus a spare part, is spread over the days
// left, so days that were missed are made up for a little at a time. No network, no clock of its own.
export const SPARE = 10;                 // percent of the month kept back
const DAY = 86_400_000;

/**
 * `perLesson`: percent of the month one lesson takes (measured). `doneToday`, `daysSinceLast`: from
 * the lessons already written. `maxPerDay`: the owner's cap (0 = off). Returns { count, why }.
 */
export function planDay({ meters, perLesson, doneToday = 0, daysSinceLast = Infinity, maxPerDay = 1, now = Date.now() }) {
  if (!(maxPerDay > 0)) return { count: 0, why: "switched off" };
  const month = meters?.find((m) => m.name === "month");
  if (!month || !Number.isFinite(month.used) || !(perLesson > 0)) return { count: 0, why: "the allowance is unknown" };
  const daysLeft = Math.max(1, Math.ceil((Date.parse(month.resetsAt) - now) / DAY));
  const lessonsLeft = (100 - SPARE - month.used) / perLesson + doneToday;       // from this morning
  if (lessonsLeft - doneToday < 1) return { count: 0, why: `the month's allowance is used (${month.used}%, ${SPARE}% kept spare)` };
  const rate = lessonsLeft / daysLeft;
  // Less than one a day: wait until the time between lessons has passed.
  const due = rate >= 1 ? Math.floor(rate) : doneToday || daysSinceLast < Math.round(1 / rate) ? 0 : 1;
  if (rate < 1 && !due) return { count: 0, why: `one lesson every ${Math.round(1 / rate)} days keeps within the allowance` };
  let count = Math.min(due, maxPerDay) - doneToday;
  if (count <= 0) return { count: 0, why: "today's lessons are written" };
  for (const m of meters) {
    if (m === month) continue;
    const fits = Math.floor(((100 - m.used) * m.share) / 100 / (perLesson * 1.25));     // a lesson can take more than usual
    if (fits < count) { count = Math.max(0, fits); if (!count) return { count, why: `the ${m.name} limit is nearly used (${m.used}%), until ${m.resetsAt}` }; }
  }
  return { count, why: `${rate.toFixed(1)} a day fits the allowance left` };
}
/** Whether a request may still be sent: every short limit under `stop` percent (a check sends two large requests at once), and the month above its spare part. */
export const mayContinue = (meters, stop = 90) => (meters ?? []).every((m) => m.used < (m.name === "month" ? 100 - SPARE : stop));
