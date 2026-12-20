import { test } from "node:test";
import assert from "node:assert/strict";
import { splitSentences, readingMinutes } from "../js/text.js";

test("Listen doesn't break numbers or abbreviations", () => {
  assert.deepEqual(splitSentences("The model reached an AUROC of 0.92 vs. 0.85 for Tangram (Fig. 2). It also ran faster."),
    ["The model reached an AUROC of 0.92 vs. 0.85 for Tangram (Fig. 2).", "It also ran faster."]);
  assert.deepEqual(splitSentences("Smith et al. reported this, e.g. in mice. J. Doe agreed! Why? Because."),
    ["Smith et al. reported this, e.g. in mice.", "J. Doe agreed!", "Why?", "Because."]);
});

test("sentences ending in quotes or brackets still split", () => {
  assert.deepEqual(splitSentences("They called it “scaling.” Then it failed (badly.) Next one."), ["They called it “scaling.”", "Then it failed (badly.)", "Next one."]);
});

test("very long sentences are split at a comma so iOS doesn't cut them off", () => {
  const long = `${"word ".repeat(40)}and then, ${"more ".repeat(30)}end.`;
  const parts = splitSentences(long);
  assert.ok(parts.length >= 2);
  assert.ok(parts.every((p) => p.length <= 220));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), long.replace(/\s+/g, " ").trim());
});

test("reading time", () => {
  assert.equal(readingMinutes("one two"), 1);
  assert.equal(readingMinutes("w ".repeat(1380)), 6);
});
