import { test } from "node:test";
import assert from "node:assert/strict";
import { dayInk, issueNumbers, viridis, rng } from "../js/look.js";

test("each weekday has its own cover ink", () => {
  assert.equal(dayInk("2026-11-25").name, "cobalt");      // a Wednesday
  assert.equal(dayInk("2026-11-26").name, "saffron");     // Thursday takes ink text
  assert.equal(dayInk("2026-11-26").inkText, true);
  assert.equal(dayInk("2026-11-29").name, "lagoon");      // Sunday
});

test("issue numbers count days from the first paper, ignoring order and repeats", () => {
  const n = issueNumbers(["2026-10-14", "2026-10-12", "2026-10-13", "2026-10-14"]);
  assert.equal(n.get("2026-10-12"), 1);
  assert.equal(n.get("2026-10-14"), 3);
  assert.equal(n.size, 3);
});

test("viridis runs from purple to yellow and clamps", () => {
  assert.equal(viridis(0), "#440154");
  assert.equal(viridis(1), "#fde725");
  assert.equal(viridis(2), "#fde725");
});

test("drawings are the same for the same seed", () => {
  const a = rng(42), b = rng(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
