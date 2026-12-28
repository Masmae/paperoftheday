import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateLesson, validateReference, validateClub, overlap } from "../js/schema.js";
import { lesson, course } from "./fixtures/lesson.mjs";

const sources = new Map([["lun2016", { id: "lun2016", url: "https://doi.org/10.1186/s13059-016-0947-7" }]]);
const ok = (L, o = { course, sources }) => validateLesson(L, o);

test("a complete lesson validates", () => {
  const r = ok(lesson());
  assert.deepEqual(r.errors, []);
});

test("a check needs one piece of feedback per choice and an answer in range", () => {
  const L = lesson();
  L.blocks[3].feedbackByChoice.pop();
  L.opening.prediction.answer = 7;
  const { errors } = ok(L);
  assert.ok(errors.some((e) => e.startsWith("blocks[3].feedbackByChoice")), errors.join("\n"));
  assert.ok(errors.some((e) => e.startsWith("opening.prediction.answer")));
});

test("the teaching sequence is enforced: worked example after explanation, faded after worked, one of each", () => {
  const L = lesson();
  const faded = L.blocks.splice(6, 1)[0];
  L.blocks.splice(1, 0, faded);
  assert.ok(ok(L).errors.includes("blocks: the faded example comes after the worked example"));
  const M = lesson();
  M.blocks = M.blocks.filter((b) => b.type !== "workedExample");
  assert.ok(ok(M).errors.includes("blocks: exactly 1 worked example outside the deeper material"));
});

test("required explanation length is bounded", () => {
  const L = lesson();
  for (const b of L.blocks) if (b.type === "explanation") b.text = "Too short.";
  assert.ok(ok(L).errors.some((e) => /words of required explanation/.test(e)));
});

test("review items: varied per skill, new questions, and at least one transfer", () => {
  const L = lesson();
  L.reviewItems = L.reviewItems.map((it) => ({ ...it, kind: "recall" }));
  const e = ok(L).errors;
  assert.ok(e.includes("reviewItems: at least 2 kinds of item for skill normalization"));
  assert.ok(e.includes("reviewItems: at least one transfer item"));
  const M = lesson();
  M.reviewItems[0].prompt = M.blocks[3].prompt;                    // a copy of an inline check
  assert.ok(ok(M).errors.some((x) => /repeats an inline check/.test(x)));
});

test("skills, prerequisites and sources are checked against the course and the catalogue", () => {
  const L = lesson();
  L.skills = ["normalization"];
  L.prerequisites = ["u99-01"];
  L.sources[0].url = "https://example.com/made-up";
  const e = ok(L).errors;
  assert.ok(e.includes("skills: must include representation-choice (from the lesson spec)"));
  assert.ok(e.includes("prerequisites: unknown lesson u99-01"));
  assert.ok(e.some((x) => /url differs/.test(x)));
});

test("diagrams: known template, data of the right shape, real data only by dataset key", () => {
  const L = lesson();
  L.blocks[1] = { type: "diagram", template: "bars", data: { categories: ["a", "b"], series: [{ label: "s", values: [1] }] }, caption: "c", alt: "a" };
  assert.ok(ok(L).errors.some((e) => e.startsWith("blocks[1].data.series")));
  L.blocks[1] = { type: "diagram", template: "scatter", data: { dataset: "pbmc3k", key: "secret" }, caption: "c", alt: "a" };
  assert.ok(ok(L).errors.some((e) => e.startsWith("blocks[1].data: a dataset key")));
  L.blocks[1] = { type: "diagram", template: "pie", data: {}, caption: "c", alt: "a" };
  assert.ok(ok(L).errors.some((e) => e.startsWith("blocks[1].template")));
});

test("illustrative numbers must be labeled; text has balanced math and no placeholders", () => {
  const L = lesson();
  delete L.opening.data.illustrative;
  L.blocks[0].text += " The cost is $5 TODO.";
  const e = ok(L).errors;
  assert.ok(e.some((x) => /label it illustrative/.test(x)));
  assert.ok(e.some((x) => /unbalanced \$/.test(x)));
  assert.ok(e.some((x) => /placeholder/.test(x)));
});

test("a reference topic is shorter: mechanism, worked example, check, glossary; no faded example", () => {
  const L = lesson();
  const R = {
    schema: 1, kind: "reference", id: "ref-bio-091", from: "bio-091", title: "Short-read sequencing", summary: "How Illumina reads arise.",
    blocks: [L.blocks[0], L.blocks[4], L.blocks[3]], glossary: L.glossary.slice(0, 2), sources: L.sources,
  };
  assert.deepEqual(validateReference(R, { sources }).errors, []);
  R.blocks.push(L.blocks[6]);
  assert.ok(validateReference(R, { sources }).errors.includes("blocks: no faded example in a reference topic"));
});

test("a journal-club session needs its five steps and the reader's evidence challenge", () => {
  const c = (p) => ({ prompt: p, choices: ["a", "b", "c"], answer: 1, feedbackByChoice: ["no a", "yes b", "no c"] });
  const C = {
    schema: 1, kind: "club", id: "club-2026-12-27", paperHref: "#/day/2026-12-27", paper: { title: "Virtual ST" }, researchQuestion: "Can H&E predict spatial expression?",
    studyDesign: { population: "387 tumors", assay: "Visium HD", intervention: "none", outcome: "correlation" },
    prediction: c("What would convince you?"),
    evidence: { observation: "Top quartile > 0.56", figureRef: "Abstract", metric: "Spearman", question: c("What does it establish?") },
    conceptPrimer: { text: Array(120).fill("word").join(" ") },
    critique: { claim: "VST predicts expression", question: c("Most important alternative?"), alternatives: ["composition", "noise"], missingEvidence: ["ceiling"] },
    verdict: { prompt: "One sentence", workedAnswer: "It ranks some genes well.", rubric: ["scope", "metric"] },
    challenge: [{ question: "Most genes?", answer: "No.", explanation: "Top quartile only." }],
  };
  assert.deepEqual(validateClub(C).errors, []);
  delete C.challenge;
  assert.ok(validateClub(C).errors.some((e) => e.startsWith("challenge")));
});

test("the real course file is consistent: 12 units of 8, known skills, known prerequisites, a pilot of 8", () => {
  const real = JSON.parse(readFileSync(new URL("../learn/course.json", import.meta.url), "utf8"));
  assert.equal(real.units.length, 12);
  for (const u of real.units) assert.equal(u.lessons.length, 8, u.id);
  const ids = new Set(real.units.flatMap((u) => u.lessons.map((l) => l.id)));
  const skills = new Set(real.skills.map((s) => s.id));
  assert.equal(ids.size, 96);
  for (const l of real.units.flatMap((u) => u.lessons)) {
    for (const k of ["title", "question", "objective"]) assert.ok(l[k]?.length > 10, `${l.id}.${k}`);
    for (const s of l.skills) assert.ok(skills.has(s), `${l.id}: ${s}`);
    for (const p of l.prerequisites) assert.ok(ids.has(p), `${l.id}: ${p}`);
  }
  assert.equal(real.pilot.length, 8);
  for (const id of real.pilot) assert.ok(ids.has(id));
  assert.ok(real.skills.every((s) => real.areas.some((a) => a.id === s.area)));
});

test("word overlap finds a reworded copy but not a different question", () => {
  assert.ok(overlap("What does total-count normalization discard?", "What does total count normalization discard") > 0.7);
  assert.ok(overlap("What does total-count normalization discard?", "Which split tests new patients?") < 0.2);
});
