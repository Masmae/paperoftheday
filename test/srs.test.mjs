import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewSession, gradeCard, addDays, INTERVALS } from "../js/srs.js";

const q = { q: "?", options: ["a", "b"], answer: 0 };
const card = (due, box = 1, missed = false) => ({ q, due, box, ...(missed ? { missed: true } : {}) });
const today = "2026-12-27";

test("a session is five questions: missed first, then the most overdue", () => {
  const cards = {
    "bio-001#0": card("2026-12-26"), "bio-002#0": card("2026-12-20"), "bio-003#0": card("2026-12-27", 0, true),
    "bio-004#0": card("2026-12-25"), "bio-005#0": card("2026-12-24"), "bio-006#0": card("2026-12-23"), "bio-007#0": card("2026-12-28"),
  };
  const { session, due, nextDue } = reviewSession(cards, today);
  assert.equal(due, 6);
  assert.deepEqual(session.map(([id]) => id), ["bio-003#0", "bio-002#0", "bio-006#0", "bio-005#0", "bio-004#0"]);
  assert.deepEqual(nextDue, { date: "2026-12-28", count: 1 });
});

test("one lesson can't fill a session while others are due", () => {
  const cards = { "a#0": card("2026-12-01"), "a#1": card("2026-12-01"), "a#2": card("2026-12-01"), "a#3": card("2026-12-01"), "b#0": card("2026-12-20") };
  const ids = reviewSession(cards, today).session.map(([id]) => id);
  assert.deepEqual(ids.slice(0, 3), ["a#0", "a#1", "b#0"]);
  assert.equal(ids.length, 5, "the rest still fill the session when nothing else is due");
});

test("nothing due: an empty session that says when the next one is", () => {
  const r = reviewSession({ "x#0": card("2027-01-02"), "y#0": card("2027-01-02"), "z#0": card("2027-01-05") }, today);
  assert.deepEqual(r.session, []);
  assert.equal(r.due, 0);
  assert.deepEqual(r.nextDue, { date: "2027-01-02", count: 2 });
  assert.deepEqual(reviewSession({}, today), { session: [], due: 0, nextDue: null });
});

test("grading: right moves up a box, wrong comes back tomorrow", () => {
  const fresh = gradeCard(undefined, q, true, today);
  assert.equal(fresh.box, 1);
  assert.equal(fresh.due, addDays(today, INTERVALS[1]));
  const missed = gradeCard({ box: 4, due: today }, q, false, today);
  assert.deepEqual([missed.box, missed.due, missed.missed], [0, "2026-12-28", true]);
  assert.equal(gradeCard({ box: 5 }, q, true, today).box, 5);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
