import { test } from "node:test";
import assert from "node:assert/strict";
import { lessonsToWrite } from "../scripts/lib/learnplan.mjs";

const order = Array.from({ length: 110 }, (_, i) => `bio-${String(i + 1).padStart(3, "0")}`);
const range = (a, b) => order.slice(a - 1, b);
const set = (...xs) => new Set(xs.flat());

test("a new learner gets the first three lessons", () => {
  assert.deepEqual(lessonsToWrite(order, set(), set()), ["bio-001", "bio-002", "bio-003"]);
});

test("in order: the three from your place in the course", () => {
  assert.deepEqual(lessonsToWrite(order, set(range(1, 10)), set(range(1, 11))), ["bio-012", "bio-013"]);
});

test("finishing a lesson far ahead adds the few after it, not the whole gap", () => {
  const out = lessonsToWrite(order, set("bio-001", "bio-107"), set("bio-001", "bio-002", "bio-003", "bio-004", "bio-107"));
  assert.deepEqual(out, ["bio-108", "bio-109", "bio-110"]);
  assert.ok(out.length < 10, "no backlog of ~100 lessons");
});

test("your place in the course comes first, then the rest in course order", () => {
  const out = lessonsToWrite(order, set("bio-050", "bio-020"), set());
  assert.deepEqual(out, ["bio-001", "bio-002", "bio-003", "bio-021", "bio-022", "bio-023", "bio-051", "bio-052", "bio-053"]);
});

test("a finished course or a fully written window writes nothing", () => {
  assert.deepEqual(lessonsToWrite(order, set(order), set()), []);
  assert.deepEqual(lessonsToWrite(order, set("bio-001"), set(range(1, 5))), []);
});
