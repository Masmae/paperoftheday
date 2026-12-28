import { test } from "node:test";
import assert from "node:assert/strict";
import { lenientJSON } from "../scripts/lib/ask.mjs";

test("model JSON with LaTeX: commands survive, real escapes stay escapes, nothing is doubled twice", () => {
  const raw = String.raw`{"a": "$\lambda + \frac{1}{2} \\sum_i \theta$ and\nNext \"q\" \u00e9 \nabla \beta \text{x} \\lambda\n\nThe end \tau",}`;
  assert.equal(lenientJSON(raw).a, "$\\lambda + \\frac{1}{2} \\sum_i \\theta$ and\nNext \"q\" é \\nabla \\beta \\text{x} \\lambda\n\nThe end \\tau");
});
