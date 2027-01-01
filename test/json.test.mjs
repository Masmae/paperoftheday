import { test } from "node:test";
import assert from "node:assert/strict";
import { lenientJSON, hoist } from "../scripts/lib/ask.mjs";
import { provider } from "../scripts/lib/provider.mjs";
import { readAnswer } from "../scripts/lib/plans.mjs";

test("an answer from a plan counts only when the model asked for gave it and finished", () => {
  const line = (over) => `{"type":"session"}\n${JSON.stringify({ type: "turn_end", message: { provider: "openai-codex", model: "gpt-6.2-sol", stopReason: "stop", content: [{ type: "thinking", thinking: "…" }, { type: "text", text: "{}" }], usage: { input: 10, output: 5, cacheRead: 2, cacheWrite: 0, totalTokens: 17, cost: { total: 0.01 } }, ...over } })}\n`;
  assert.deepEqual(readAnswer(line(), "openai-codex", "gpt-6.2-sol"), { text: "{}", list: 0.01, usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 } });
  assert.throws(() => readAnswer(line({ provider: "anthropic", model: "x" }), "openai-codex", "gpt-6.2-sol"), /answered instead/);
  assert.throws(() => readAnswer(line({ stopReason: "error", errorMessage: "limit" }), "openai-codex", "gpt-6.2-sol"), /limit/);
});

test("with GPT writing, no GPT model reviews or confirms", () => {
  const p = provider("gpt");
  for (const m of [...p.reviewers, ...p.confirmers]) assert.doesNotMatch(m, /codex|gpt/);
});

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
