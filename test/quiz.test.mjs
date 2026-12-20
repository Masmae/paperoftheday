import { test } from "node:test";
import assert from "node:assert/strict";
import { answerStandsOut, quizBalanced, shuffleQuiz } from "../scripts/lib/quiz.mjs";

const q = (options, answer) => ({ q: "?", options, answer, explain: "" });
const giveaway = q(["Short.", "Also short.", "Because they allow rapid, reversible associations that respond to cellular signals.", "Nope."], 2);
const fair = q(["Weak bonds break and reform quickly", "Covalent bonds are always stronger", "Water blocks every covalent bond", "Proteins never bind nucleic acids"], 0);

test("a right answer that is much longer than the rest stands out", () => {
  assert.equal(answerStandsOut(giveaway), true);
  assert.equal(answerStandsOut(fair), false);
});

test("a quiz may have at most one giveaway in four questions", () => {
  assert.equal(quizBalanced([giveaway, fair, fair, fair]), true);
  assert.equal(quizBalanced([giveaway, giveaway, fair, fair]), false);
});

test("shuffling keeps the right answer's text and spreads its position", () => {
  const seq = [0.9, 0.1, 0.5, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6];
  let i = 0;
  const random = () => seq[i++ % seq.length];
  const quiz = Array.from({ length: 8 }, () => q(["right", "w1", "w2", "w3"], 0));
  const out = shuffleQuiz(quiz, random);
  for (const x of out) assert.equal(x.options[x.answer], "right");
  assert.ok(new Set(out.map((x) => x.answer)).size > 1, "not always the same position");
});
