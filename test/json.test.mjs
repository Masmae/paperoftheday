import { test } from "node:test";
import assert from "node:assert/strict";
import { lenientJSON, hoist } from "../scripts/lib/ask.mjs";

test("an escaped character followed by a letter is still that character", () => {
  assert.equal(lenientJSON(String.raw`{"a": "Box\u2013Muller, \u2018x\u2019, $\underline{x}$"}`).a, "Box–Muller, ‘x’, $\\underline{x}$");
});

test("brackets GLM forgets: a list never opened, an object never closed, keys left inside a nested object", () => {
  assert.deepEqual(lenientJSON(`{"q": {"answer": 1, "feedback": "No.", "Yes: right.", "No."], "misconception": "m"}}`), { q: { answer: 1, feedback: ["No.", "Yes: right.", "No."], misconception: "m" } });
  assert.deepEqual(lenientJSON(`{"blocks": [{"type": "text", "text": "One.", {"type": "check"}], "n": 1}`), { blocks: [{ type: "text", text: "One." }, { type: "check" }], n: 1 });
  assert.deepEqual(hoist({ hook: "h", sections: [{ heading: "a" }, { heading: "b", quiz: [1], recap: [2] }] }, ["hook", "quiz", "recap"]), { hook: "h", sections: [{ heading: "a" }, { heading: "b" }], quiz: [1], recap: [2] });
});

test("model JSON with unescaped quotes or line breaks, or something after the object, is still read", () => {
  assert.deepEqual(lenientJSON(`{"a": "the "open" state, then
more", "b": ["x", "y",], "c": {"d": 1,}}\n{"extra": true}`), { a: `the "open" state, then\nmore`, b: ["x", "y"], c: { d: 1 } });
  assert.throws(() => lenientJSON(`{"a": "cut off`), /JSON/);
});

test("model JSON with forgotten or stray brackets and commas is put right, never silently cut short", () => {
  const want = { a: [{ b: "x" }, { b: "y" }], c: { d: 1 }, e: ["z"] };
  for (const [why, s] of Object.entries({
    "missing comma between items": `{"a": [{"b": "x"} {"b": "y"}], "c": {"d": 1}, "e": ["z"]}`,
    "missing comma between keys": `{"a": [{"b": "x"}, {"b": "y"}]\n "c": {"d": 1}, "e": ["z"]}`,
    "object never closed in a list": `{"a": [{"b": "x"}, {"b": "y"], "c": {"d": 1}, "e": ["z"]}`,
    "list never closed": `{"a": [{"b": "x"}, {"b": "y"}, "c": {"d": 1}, "e": ["z"]}`,
    "one bracket too many": `{"a": [{"b": "x"}, {"b": "y"}]}, "c": {"d": 1}, "e": ["z"]}`,
    "a stray bracket": `{"a": [{"b": "x"}, {"b": "y"}], "c": {"d": 1]}, "e": ["z"]}`,
  })) assert.deepEqual(lenientJSON(s), want, why);
});

test("model JSON with LaTeX: commands survive, real escapes stay escapes, nothing is doubled twice", () => {
  const raw = String.raw`{"a": "$\lambda + \frac{1}{2} \\sum_i \theta$ and\nNext \"q\" \u00e9 \nabla \beta \text{x} \\lambda\n\nThe end \tau",}`;
  assert.equal(lenientJSON(raw).a, "$\\lambda + \\frac{1}{2} \\sum_i \\theta$ and\nNext \"q\" é \\nabla \\beta \\text{x} \\lambda\n\nThe end \\tau");
});
