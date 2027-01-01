import { test } from "node:test";
import assert from "node:assert/strict";
import { GUIDE, STRUCTURE, styleProblems } from "../scripts/lib/style.mjs";

const para = "**Evidence lower bound.** The bound replaces an intractable likelihood by a tractable objective. Its gap equals a divergence, so maximising it approximates the posterior (Smith et al. 2020).";
const lesson = (over = {}) => ({ track: "ml", hook: "Latent-variable models describe data.", sections: STRUCTURE.ml.map(([[heading]]) => ({ heading, blocks: [{ type: "text", text: para }] })), ...over });

test("a lesson in the standard structure and style has no problems", () => {
  assert.deepEqual(styleProblems(lesson()), { errors: [], warnings: [] });
  const bio = { ...lesson(), track: "bio", sections: STRUCTURE.bio.map(([names]) => ({ heading: names.at(-1), blocks: [{ type: "text", text: para }] })) };
  assert.deepEqual(styleProblems(bio).errors, [], "either heading of a section is allowed");
});
test("other sections, address, drama, questions and dashes are errors with their place", () => {
  const C = lesson(), at = (text) => { const D = structuredClone(C); D.sections[1].blocks[0].text = text; return styleProblems(D).errors; };
  C.sections.reverse();
  assert.match(styleProblems(C).errors[0], /^sections: must be exactly/);
  C.sections.reverse();
  for (const t of ["If you maximise it, the gap closes.", "This is a striking result.", "Why does the bound hold?", "The bound — a tractable one — holds."]) {
    const e = at(t);
    assert.equal(e.length, 1, t); assert.match(e[0], /^sections\[1\]\.blocks\[0\]: /);
  }
  assert.deepEqual(at("For $x?$ the term `you` is a symbol, and the range 20–24 is a range."), []);
});
test("the guide's own model paragraphs keep its rules", () => {
  for (const [, text] of GUIDE.split("Two model paragraphs")[1].matchAll(/: "(\*\*[\s\S]+?)"(?:\n|$)/g)) {
    const C = lesson(); C.sections[0].blocks[0].text = text;
    assert.deepEqual(styleProblems(C), { errors: [], warnings: [] });
  }
});
