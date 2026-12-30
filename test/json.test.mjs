import { test } from "node:test";
import assert from "node:assert/strict";
import { lenientJSON } from "../scripts/lib/ask.mjs";

test("model JSON with unescaped quotes or line breaks, or something after the object, is still read", () => {
  assert.deepEqual(lenientJSON(`{"a": "the "open" state, then
more", "b": ["x", "y",], "c": {"d": 1,}}\n{"extra": true}`), { a: `the "open" state, then\nmore`, b: ["x", "y"], c: { d: 1 } });
  assert.throws(() => lenientJSON(`{"a": "cut off`), /JSON/);
});

test("model JSON with LaTeX: commands survive, real escapes stay escapes, nothing is doubled twice", () => {
  const raw = String.raw`{"a": "$\lambda + \frac{1}{2} \\sum_i \theta$ and\nNext \"q\" \u00e9 \nabla \beta \text{x} \\lambda\n\nThe end \tau",}`;
  assert.equal(lenientJSON(raw).a, "$\\lambda + \\frac{1}{2} \\sum_i \\theta$ and\nNext \"q\" é \\nabla \\beta \\text{x} \\lambda\n\nThe end \\tau");
});
