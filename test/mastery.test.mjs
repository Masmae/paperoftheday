import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, stateCounts, struggling, RETAIN_DELAY } from "../js/mastery.js";
import { addDays } from "../js/retrieval.js";

const d0 = "2026-12-28";
const attempt = (item, ok, o = {}) => ({ type: "attempt", item, ok, independent: true, ...o });

test("introduced → practicing → understood on evidence, not on finishing a lesson", () => {
  let r = applyEvent(undefined, { type: "introduced" }, d0);
  assert.equal(r.state, "introduced");
  r = applyEvent(r, attempt("a", false), d0);
  assert.equal(r.state, "practicing", "any independent attempt, right or wrong, is practice");
  r = applyEvent(r, attempt("b", true), d0);
  assert.equal(r.state, "understood");
  assert.deepEqual(r.by, ["b"]);
});

test("inline checks are feedback, not evidence: they don't move the state", () => {
  let r = applyEvent(undefined, { type: "introduced" }, d0);
  r = applyEvent(r, { type: "attempt", item: "check", ok: true, independent: false }, d0);
  assert.equal(r.state, "introduced");
  assert.equal(r.log.length, 1);
});

test("an answer reached with a hint is practice, not understanding", () => {
  let r = applyEvent(undefined, { type: "introduced" }, d0);
  r = applyEvent(r, attempt("a", true, { hinted: true }), d0);
  assert.equal(r.state, "practicing");
});

test("retained needs a different item, unaided, after the delay", () => {
  let r = applyEvent(applyEvent(undefined, { type: "introduced" }, d0), attempt("a", true), d0);
  assert.equal(r.state, "understood");
  r = applyEvent(r, attempt("b", true), addDays(d0, RETAIN_DELAY - 1));
  assert.equal(r.state, "understood", "too soon");
  r = applyEvent(r, attempt("a", true), addDays(d0, RETAIN_DELAY + 2));
  assert.equal(r.state, "understood", "the same item that earned understood doesn't count");
  r = applyEvent(r, attempt("c", true, { hinted: true }), addDays(d0, RETAIN_DELAY + 2));
  assert.equal(r.state, "understood", "a hint doesn't count");
  r = applyEvent(r, attempt("c", true), addDays(d0, RETAIN_DELAY + 2));
  assert.equal(r.state, "retained");
});

test("missing a retained skill sends it back to understood; misses never block or drop below practicing", () => {
  let r = { state: "retained", at: { understood: d0, retained: addDays(d0, 5) }, by: ["a"], log: [] };
  r = applyEvent(r, attempt("d", false), addDays(d0, 10));
  assert.equal(r.state, "understood");
  assert.equal(r.at.understood, addDays(d0, 10), "has to be shown again after a fresh delay");
  r = applyEvent(r, attempt("e", false), addDays(d0, 11));
  assert.equal(r.state, "understood");
});

test("counts by state and the skills you're still confusing", () => {
  const recs = {
    a: { state: "retained", log: [{ ok: true, independent: true }] },
    b: { state: "practicing", log: [{ ok: true, independent: true }, { ok: false, independent: true }] },
    c: { state: "introduced", log: [] },
  };
  assert.deepEqual(stateCounts(recs, ["a", "b", "c", "z"]), { introduced: 1, practicing: 1, understood: 0, retained: 1 });
  assert.deepEqual(struggling(recs), ["b"]);
});
