import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, checkNumbers, checkDataNumbers, close, answerMatches } from "../js/numeric.js";
import { lesson } from "./fixtures/lesson.mjs";

test("the expression language: precedence, power, functions, names", () => {
  assert.equal(evaluate("10000 * 20 / 2000"), 100);
  assert.equal(evaluate("2 + 3 * 4 ^ 2"), 50);
  assert.equal(evaluate("-2 ^ 2"), -4);
  assert.equal(evaluate("2 ^ 3 ^ 2"), 512);
  assert.ok(Math.abs(evaluate("exp(-0.6)") - 0.5488) < 1e-4);
  assert.equal(evaluate("max(1, x, 3)", { x: 7 }), 7);
  assert.equal(evaluate("round(0.66666, 2)"), 0.67);
  assert.equal(evaluate("6000 / (1 + (1000 - 1) * 0.1)").toFixed(2), "59.46");
  assert.throws(() => evaluate("y + 1"), /unknown name y/);
  assert.throws(() => evaluate("process.exit()"), /./);
  assert.throws(() => evaluate("1 / 0"), /finite/);
});

test("claimed values are compared within 1% or the rounding of the digits written", () => {
  assert.ok(close(0.5488, 0.549));
  assert.ok(close(59.46, 59.5));
  assert.ok(close(0.0907, 0.091));
  assert.ok(!close(0.0907, 0.12));
  assert.ok(!close(100, 110));
  assert.ok(close(4533, 4533));
});

test("a correct lesson passes and every computed step is counted", () => {
  const r = checkNumbers(lesson());
  assert.deepEqual(r.problems, []);
  assert.equal(r.checked, 6);                // 4 worked steps, 1 supplied step, 1 missing step
});

test("a wrong worked step or faded answer is caught, with the recomputed value", () => {
  const L = lesson();
  L.blocks[4].steps[2].value = 80;                       // 10000 * 40 / 8000 is 50
  L.blocks[6].missingSteps[0].answer = 30;              // 10000 * 15 / 10000 is 15
  const r = checkNumbers(L);
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /steps\[2\]: 10000 \* yb \/ nb = 50, but the step says 80/.test(p)), r.problems.join("\n"));
  assert.ok(r.problems.some((p) => /missingSteps\[0\].*= 15, but the answer says 30/.test(p)));
});

test("steps build on named earlier steps; an unknown name is a problem", () => {
  const L = lesson();
  L.blocks[4].steps[3].expr = "YA / YC";
  assert.ok(checkNumbers(L).problems.some((p) => /unknown name YC/.test(p)));
});

test("a worked example with no computed steps proves nothing and is flagged", () => {
  const L = lesson();
  L.blocks[4].steps = L.blocks[4].steps.map(({ text }) => ({ text }));
  assert.ok(checkNumbers(L).problems.some((p) => /at least 2 computed steps/.test(p)));
});

test("a step that only restates an input, or a missing step already supplied, is flagged", () => {
  const L = lesson();
  L.blocks[4].steps[0].expr = "xa"; L.blocks[4].steps[0].value = 20;
  L.blocks[6].missingSteps[0].expr = "10000 * zc / nc"; L.blocks[6].missingSteps[0].answer = 30;
  const p = checkNumbers(L).problems;
  assert.ok(p.some((x) => /only restates xa/.test(x)), p.join("\n"));
  assert.ok(p.some((x) => /already supplied/.test(x)));
});

test("numbers in a real-data table must be in the dataset file, up to the rounding written", () => {
  const datasets = { pbmc3k: { libsize: { median: 2214, byType: [{ type: "B cells", median: 1772 }] }, states: { isgHigh: 0.277 } } };
  const doc = (rows) => ({ opening: { data: { columns: ["", "v"], rows, source: "pbmc3k.libsize" } }, blocks: [] });
  assert.deepEqual(checkDataNumbers(doc([["median", 2214], ["B cells", "1,772"], ["ISG-high", "27.7%"]]), datasets), []);
  assert.equal(checkDataNumbers(doc([["median", 2241]]), datasets).length, 1, "a transposed digit is caught");
  assert.deepEqual(checkDataNumbers({ opening: { data: { columns: ["a", "b"], rows: [["x", 99]], illustrative: true } }, blocks: [] }, datasets), [], "illustrative tables aren't checked");
});

test("typed answers: commas and spaces allowed, within tolerance", () => {
  const step = { answer: 15, tolerance: 0.02 };
  assert.ok(answerMatches("15", step));
  assert.ok(answerMatches(" 15.2 ", step));
  assert.ok(!answerMatches("16", step));
  assert.ok(answerMatches("4,533", { answer: 4533 }));
  assert.ok(!answerMatches("abc", step));
});
