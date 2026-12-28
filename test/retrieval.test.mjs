import { test } from "node:test";
import assert from "node:assert/strict";
import { enroll, grade, pickItem, dueSkills, reviewQueue, nextDue, addDays, INTERVALS } from "../js/retrieval.js";

const t = "2026-12-28";
const items = [
  { id: "L:r1", kind: "recall" }, { id: "L:r2", kind: "apply" }, { id: "L:r3", kind: "transfer" }, { id: "L:r4", kind: "recall" },
];

test("a skill joins the schedule when introduced, due tomorrow", () => {
  assert.deepEqual(enroll(undefined, t), { box: 0, due: addDays(t, 1), n: 0, seen: {} });
  const e = { box: 3, due: "2027-01-10", n: 4, seen: {} };
  assert.equal(enroll(e, t), e, "an existing entry is kept");
});

test("grading: unaided right climbs the ladder; with a hint it holds; wrong comes back tomorrow, marked missed", () => {
  let e = enroll(undefined, t);
  e = grade(e, items[0], { ok: true }, t);
  assert.deepEqual([e.box, e.due], [1, addDays(t, INTERVALS[1])]);
  const hinted = grade(e, items[1], { ok: true, hinted: true }, t);
  assert.deepEqual([hinted.box, hinted.due, hinted.missed], [1, addDays(t, 1), false]);
  const wrong = grade(e, items[1], { ok: false }, t);
  assert.deepEqual([wrong.box, wrong.due, wrong.missed], [0, addDays(t, 1), true]);
  assert.deepEqual(Object.keys(wrong.seen).sort(), ["L:r1", "L:r2"]);
});

test("varied items: never-seen first, then least recently seen, and not the same kind twice in a row", () => {
  let e = enroll(undefined, t);
  const asked = [];
  for (let i = 0; i < 4; i++) {
    const it = pickItem(e, items);
    asked.push(it.id);
    e = grade(e, it, { ok: true }, addDays(t, i));
  }
  assert.equal(new Set(asked).size, 4, `every item before any repeat: ${asked}`);
  for (let i = 1; i < asked.length; i++) {
    const k = (id) => items.find((x) => x.id === id).kind;
    if (k(asked[i]) === k(asked[i - 1])) assert.fail(`same kind twice: ${asked}`);
  }
  const plain = items.filter((x) => x.kind !== "transfer");
  let f = enroll(undefined, t);
  for (const it of plain) f = grade(f, it, { ok: true }, addDays(t, plain.indexOf(it)));
  assert.equal(pickItem({ ...f, lastKind: "apply" }, plain).id, "L:r1", "once all are seen, the least recently seen (of another kind)");
});

test("a transfer item comes up periodically and once the skill is established", () => {
  const seenAll = { "L:r1": "2026-12-01", "L:r2": "2026-12-02", "L:r3": "2026-12-03", "L:r4": "2026-12-04" };
  assert.equal(pickItem({ box: 2, n: 4, seen: seenAll, lastKind: "apply" }, items).kind, "transfer");
  assert.equal(pickItem({ box: 0, n: 2, seen: seenAll, lastKind: "apply" }, items).kind, "transfer", "every third review");
});

test("due skills: missed first, then most overdue, then least learned", () => {
  const s = {
    a: { box: 3, due: "2026-12-20" }, b: { box: 1, due: "2026-12-27", missed: true }, c: { box: 0, due: "2026-12-20" }, d: { box: 0, due: "2027-01-02" },
  };
  assert.deepEqual(dueSkills(s, t), ["b", "c", "a"]);
  assert.deepEqual(nextDue(s, t), { date: "2027-01-02", count: 1 });
});

test("a review round interleaves areas and picks an item per skill", () => {
  const s = { n1: { box: 0, due: "2026-12-20", seen: {} }, n2: { box: 0, due: "2026-12-21", seen: {} }, m1: { box: 0, due: "2026-12-22", seen: {} }, x: { box: 0, due: "2026-12-23", seen: {} } };
  const area = { n1: "analysis", n2: "analysis", m1: "modeling", x: "measurement" };
  const byskill = { n1: items, n2: items, m1: items };     // x has no items yet: skipped
  const q = reviewQueue(s, byskill, (k) => area[k], t, 5);
  assert.deepEqual(q.map((r) => r.skill), ["n1", "m1", "n2"]);
  assert.ok(q.every((r) => r.item?.id));
});
