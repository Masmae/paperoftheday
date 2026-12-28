import { test } from "node:test";
import assert from "node:assert/strict";
import { splitMath, tidyMath, speakable } from "../js/math.js";

const math = (tex, display = false) => ({ tex, display });

test("inline math by pandoc's rules", () => {
  assert.deepEqual(splitMath("At $37^\\circ\\text{C}$, thermal energy is $k_B T$."),
    [{ text: "At " }, math("37^\\circ\\text{C}"), { text: ", thermal energy is " }, math("k_B T"), { text: "." }]);
});

test("money stays text", () => {
  assert.deepEqual(splitMath("It costs $5 and $10 later."), [{ text: "It costs $5 and $10 later." }]);
  assert.deepEqual(splitMath("Each run costs $5M-$15M per candidate."), [{ text: "Each run costs $5M-$15M per candidate." }]);
  assert.deepEqual(splitMath("$ 5 and 6 $"), [{ text: "$ 5 and 6 $" }]);
});

test("a closing $ can't be followed by a digit", () => {
  assert.deepEqual(splitMath("between $a$1"), [{ text: "between $a$1" }]);
});

test("escaped \\$ is a literal dollar, in text and inside math", () => {
  assert.deepEqual(splitMath("Pay \\$5 and \\$10."), [{ text: "Pay $5 and $10." }]);
  assert.deepEqual(splitMath("\\$x\\$ is not math"), [{ text: "$x$ is not math" }]);
  assert.deepEqual(splitMath("$\\$5$"), [math("\\$5")]);
});

test("display math", () => {
  assert.deepEqual(splitMath("The loss:\n$$ \\mathcal{L} = -\\sum_i y_i \\log p_i $$\nis convex."),
    [{ text: "The loss:\n" }, math("\\mathcal{L} = -\\sum_i y_i \\log p_i", true), { text: "\nis convex." }]);
  assert.deepEqual(splitMath("$$a$$ and $b$"), [math("a", true), { text: " and " }, math("b")]);
});

test("an unbalanced $ is plain text", () => {
  assert.deepEqual(splitMath("only $x here"), [{ text: "only $x here" }]);
  assert.deepEqual(splitMath("$$ never closed"), [{ text: "$$ never closed" }]);
  assert.deepEqual(splitMath("$$$$"), [{ text: "$$$$" }]);
  assert.deepEqual(splitMath("trailing $"), [{ text: "trailing $" }]);
  assert.deepEqual(splitMath("$a\n\nb$"), [{ text: "$a\n\nb$" }]);
});

test("a $ inside `code` is left alone", () => {
  assert.deepEqual(splitMath("run `echo $HOME` and $x$"), [{ text: "run `echo $HOME` and " }, math("x")]);
});

test("the writer's stray line breaks inside math are repaired", () => {
  assert.equal(tidyMath("entropy ($\n\\Delta S > 0\n$) rises"), "entropy ($\\Delta S > 0$) rises");
  assert.equal(tidyMath("Costs $5.\n$10 later."), "Costs $5.\n$10 later.");
});

test("math is read aloud as words", () => {
  assert.equal(speakable("about $1.38 \\times 10^{-23}\\text{ J/K}$ here"), "about 1.38 times 10 to the -23 J/K here");
  assert.equal(speakable("at $37^\\circ\\text{C}$."), "at 37 degrees C.");
});
