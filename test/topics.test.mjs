import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { topicTags, matchLessons, paperText, paperConcepts, lessonFor, conceptWeights, courseCurriculum } from "../js/topics.js";

const curriculum = courseCurriculum(JSON.parse(readFileSync(new URL("../learn/course.json", import.meta.url), "utf8")));
const ids = (xs) => xs.map((x) => x.id);

const virtualST = {
  title: "Cell-oriented virtual spatial transcriptomics from hematoxylin and eosin stained slides and matched bulk RNA in a pan-cancer real-world cohort",
  abstract: "Spatial transcriptomics (ST) maps the tumor microenvironment (TME) and supports immuno-oncology biomarker discovery, but remains costly. We train a foundation model on Visium HD data to predict expression from H&E whole-slide images, conditioned on matched bulk RNA-seq.",
};
const cellBench = {
  title: "CellBench: task-dependent performance and generalization limits of single-cell foundation models",
  abstract: "Single-cell foundation models (scFMs) are increasingly used for transcriptomic analysis. We present CellBench, a unified benchmark of frozen scFM representations across tissues, species, and genetic perturbation screens. Classical baselines remain competitive. Under a shared decoder they fail to beat predicting no change for unseen perturbations.",
};

test("topic tags separate biology, data and method, and ignore look-alike words", () => {
  const tags = topicTags(virtualST);
  assert.ok(ids(tags).includes("spatial"));
  assert.ok(ids(tags).includes("histology"));
  assert.ok(ids(tags).includes("tme"));
  // Ordered biology → data → method.
  const order = { domain: 0, assay: 1, method: 2 };
  assert.deepEqual(tags.map((t) => order[t.kind]), tags.map((t) => order[t.kind]).sort());
  const neural = topicTags({ title: "A neural network for protein design", abstract: "We train a deep neural network." });
  assert.ok(!ids(neural).includes("neuro"), "a neural network is not neuroscience");
  assert.ok(ids(neural).includes("protein"));
});

test("a concept named in the title outweighs one mentioned in the abstract", () => {
  const w = conceptWeights(paperText(virtualST));
  assert.ok(w.spatial > w.foundation);
});

test("lesson matching finds the lessons that explain a paper, deterministically", () => {
  const a = matchLessons(paperText(virtualST), curriculum);
  assert.equal(a[0]?.id, "u09-07", `expected the spatial predictor lesson first, got ${ids(a)}`);
  assert.ok(a.length <= 2);
  assert.notEqual(a[0]?.unit, a[1]?.unit, "at most one lesson per unit");
  assert.deepEqual(matchLessons(paperText(virtualST), curriculum), a, "same input, same answer");
  const b = matchLessons(paperText(cellBench), curriculum);
  assert.equal(b[0]?.id, "u12-01", `expected the foundation-model lesson, got ${ids(b)}`);
});

test("nothing is matched for a paper with no vocabulary in it", () => {
  assert.deepEqual(matchLessons({ title: "On the cost of coffee", body: "Prices rose." }, curriculum), []);
  assert.deepEqual(topicTags({ title: "On the cost of coffee", abstract: "Prices rose." }), []);
});

test("concepts come from the summary when it has them, else from the vocabulary", () => {
  const own = paperConcepts({ ...virtualST, summary: { concepts: [{ term: "Spatial transcriptomics", definition: "Measuring expression in place." }] } }, curriculum);
  assert.equal(own.length, 1);
  assert.equal(own[0].term, "Spatial transcriptomics");
  assert.ok(own[0].lesson?.unit === "u09", `expected a spatial lesson, got ${own[0].lesson?.id}`);
  const vocab = paperConcepts(virtualST, curriculum);
  assert.equal(vocab[0].term, "spatial transcriptomics");
  assert.equal(vocab[0].lesson?.unit, "u09");
  assert.ok(vocab[0].definition.length > 40);
});

test("a concept's lesson prefers the lesson about that one thing", () => {
  assert.equal(lessonFor("leakage", curriculum)?.unit, "u11");
  assert.equal(lessonFor("histology", curriculum)?.id, "u09-07");
  assert.equal(lessonFor("agents", curriculum), null, "no lesson declares or names it");
});
