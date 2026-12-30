import { test } from "node:test";
import assert from "node:assert/strict";
import { validateChapter, chapterWords, chapterMinutes, setSourceIds } from "../js/schema.js";
import { chapter, sources } from "./fixtures/chapter.mjs";
import { readFileSync } from "node:fs";

setSourceIds(sources.keys());
const curriculum = JSON.parse(readFileSync(new URL("../learn/curriculum.json", import.meta.url), "utf8"));
const errors = (C) => validateChapter(C, { curriculum, sources }).errors;

test("a chapter with a field of the wrong type is reported, never a crash", () => {
  const paths = [], crashes = [];
  const walk = (v, p) => { if (v && typeof v === "object") for (const k of Object.keys(v)) { paths.push([...p, k]); walk(v[k], [...p, k]); } };
  walk(chapter(), []);
  for (const p of paths) for (const bad of [null, "text", 7, {}, []]) {
    const C = chapter();
    p.slice(0, -1).reduce((o, k) => o[k], C)[p.at(-1)] = bad;
    try { validateChapter(C, { curriculum, sources }); chapterMinutes(C); } catch (e) { crashes.push(`${p.join(".")} = ${JSON.stringify(bad)}: ${e.message}`); }
  }
  assert.deepEqual(crashes, []);
});

test("a complete chapter validates against the syllabus and the catalogue", () => {
  assert.deepEqual(errors(chapter()), []);
});

test("the landmark experiment is required and must cite one of the lesson's sources", () => {
  const C = chapter();
  C.sections[1].blocks[1].source = "nobody2020";
  assert.ok(errors(C).some((e) => e.includes("experiment") || e.includes(".source")));
  C.sections[1].blocks.pop();
  assert.ok(errors(C).some((e) => e.includes("at least 1 experiment")));
});

test("two or three questions inside the text, each with feedback for every choice and no giveaway", () => {
  const C = chapter();
  C.sections[0].blocks.shift();
  assert.ok(errors(C).some((e) => e.includes("checks in the text")));
  const D = chapter();
  D.sections[0].blocks[0].choices[0] = "Mismatch repair fixes it, using the hemimethylated strand signal to tell which base is new";
  assert.ok(errors(D).some((e) => e.includes("gives itself away")));
  const E = chapter();
  E.sections[0].blocks[0].feedbackByChoice.pop();
  assert.ok(errors(E).some((e) => e.includes("feedbackByChoice")));
});

test("idea seeds need a test; models need tools with where they break", () => {
  const C = chapter();
  delete C.ideas[0].test;
  C.models.tools[0].breaks = "";
  const e = errors(C);
  assert.ok(e.some((x) => x.startsWith("ideas[0].test")));
  assert.ok(e.some((x) => x.startsWith("models.tools")));
});

test("quiz needs an unfamiliar case; review prompts must be new questions", () => {
  const C = chapter();
  for (const q of C.quiz) q.kind = "recall";
  C.reviewItems[0].prompt = C.quiz[0].prompt;
  const e = errors(C);
  assert.ok(e.some((x) => x.includes("apply or transfer")));
  assert.ok(e.some((x) => x.startsWith("reviewItems[0]") && x.includes("repeats")));
});

test("length is bounded (8–15 minutes), source ids never appear in text, and math is balanced", () => {
  const C = chapter();
  C.sections[0].blocks[1].text = "Short.";
  C.sections[1].blocks[0].text = "As lindahl1993 showed, $x is wrong.";
  const e = errors(C);
  assert.ok(e.some((x) => x.startsWith("words:")));
  assert.ok(e.some((x) => x.includes("source id")));
  assert.ok(e.some((x) => x.includes("unbalanced $")));
  assert.ok(chapterMinutes(chapter()) >= 8 && chapterMinutes(chapter()) <= 15);
  assert.ok(chapterWords(chapter()).models >= 220);
});

test("identity is checked against the syllabus", () => {
  const C = chapter();
  C.unit = "bio-u04";
  assert.ok(errors(C).some((e) => e.startsWith("id:")));
});
