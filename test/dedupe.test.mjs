import { test } from "node:test";
import assert from "node:assert/strict";
import { normKey, keyOf, titleKey, seenFrom, isSeen, addToPool } from "../scripts/lib/pick.mjs";

test("every arXiv version of a paper has one key", () => {
  const keys = ["https://arxiv.org/abs/2610.24458v1", "https://arxiv.org/abs/2610.24458v2", "http://arxiv.org/abs/2610.24458", "https://arxiv.org/pdf/2610.24458v3", "10.48550/arXiv.2610.24458"];
  assert.deepEqual(new Set(keys.map(normKey)), new Set(["arxiv:2610.24458"]));
  assert.equal(normKey("https://arxiv.org/abs/q-bio/0601001v2"), "arxiv:q-bio/0601001");
});

test("DOIs are compared without their URL prefix or case", () => {
  assert.equal(normKey("https://doi.org/10.1038/S41592-026-03343-Z"), "10.1038/s41592-026-03343-z");
  assert.equal(keyOf({ doi: "10.1038/s41592-026-03343-z", url: "x" }), "10.1038/s41592-026-03343-z");
  assert.equal(keyOf({ doi: null, url: "https://arxiv.org/abs/2612.04139v2" }), "arxiv:2612.04139");
});

test("titles match across punctuation, case and accents; short titles don't", () => {
  assert.equal(titleKey("Single-cell foundation models: a benchmark."), titleKey("Single cell foundation models — A benchmark"));
  assert.equal(titleKey("Modèle de cellules uniques pour la transcriptomique"), titleKey("Modele de cellules uniques pour la transcriptomique"));
  assert.equal(titleKey("Editorial"), null);
});

test("a served paper is seen again under another version, its journal version, or the same title", () => {
  const seen = seenFrom([{
    paper: { title: "A transformer for spatial transcriptomics at atlas scale", doi: null, url: "https://arxiv.org/abs/2610.24458v1" },
    also: [{ title: "Perturbation response prediction with graph neural networks", doi: "10.64898/2026.09.23.753348", publishedDoi: "10.1038/s41587-026-00001-1", url: "https://doi.org/10.64898/2026.09.23.753348" }],
  }]);
  assert.ok(isSeen({ title: "x", doi: null, url: "https://arxiv.org/abs/2610.24458v2" }, seen), "arXiv v2");
  assert.ok(isSeen({ title: "Other title entirely, long enough to count", doi: "10.1038/s41587-026-00001-1" }, seen), "journal version of a served preprint");
  assert.ok(isSeen({ title: "A Transformer for Spatial Transcriptomics at Atlas Scale.", doi: "10.1101/2026.01.01.000001" }, seen), "same title, other DOI");
  assert.ok(isSeen({ title: "Journal paper under a new title, long enough", doi: "10.1/zz", publishedDoi: null }, seen) === false);
  // The reverse link: a preprint whose journal version was served.
  const seen2 = seenFrom([{ paper: { title: "t", doi: "10.1038/s41587-026-00002-2" } }]);
  assert.ok(isSeen({ title: "Preprint with a different and long title here", doi: "10.64898/2026.01.02.1", publishedDoi: "10.1038/s41587-026-00002-2" }, seen2));
});

test("the pool keeps one copy of a paper found by two sources", () => {
  const pool = new Map();
  const journal = { title: "Deep generative models of single-cell perturbation responses", abstract: "a", doi: "10.1038/s41592-026-1", url: "u1" };
  const preprint = { title: "Deep generative models of single-cell perturbation responses", abstract: "b", doi: "10.64898/2026.05.01.1", url: "u2" };
  const linked = { title: "A different preprint title that links to a journal paper", abstract: "c", doi: "10.64898/2026.05.02.2", url: "u3", publishedDoi: "10.1038/s41592-026-2" };
  const itsJournal = { title: "The journal title of that same linked paper, renamed", abstract: "d", doi: "10.1038/s41592-026-2", url: "u4" };
  assert.equal(addToPool(pool, [journal, preprint, linked, itsJournal], { firstSeen: "2026-12-20" }), 2);
  assert.equal(pool.get("10.1038/s41592-026-1").firstSeen, "2026-12-20");
  // Already there: not added again, and its first-seen day is kept.
  assert.equal(addToPool(pool, [{ ...journal, abstract: "again" }], { firstSeen: "2026-12-21" }), 0);
  assert.equal(pool.get("10.1038/s41592-026-1").abstract, "a");
});
