import { test } from "node:test";
import assert from "node:assert/strict";
import { validSummary, normalizeSummary } from "../scripts/lib/pick.mjs";
import { readingEstimate, summaryParts } from "../js/text.js";

const old = { tldr: "One line.", background: "Why.", approach: "What.", findings: ["A.", "B."], why: "So what.", limitations: "But.", source: "bioRxiv full text", model: "m", chars: 9000 };

test("old summaries (no new fields) are still valid", () => {
  assert.ok(validSummary(old));
  assert.ok(!validSummary({ ...old, findings: [] }));
  assert.ok(!validSummary({ ...old, why: " " }));
});

test("the new fields are kept when well-formed and dropped otherwise, never invented", () => {
  const s = normalizeSummary({
    ...old, result: "AUROC 0.91 vs 0.84 (Fig. 3).",
    evidence: { data: "12 cohorts, 2.1M cells", comparator: "PCA, scVI", validation: "Not reported", metric: null, implication: "  Use PCA first. ", limitation: "N/A", extra: "x" },
    concepts: [{ term: "Zero-change baseline", definition: "Predicting no change." }, { term: "", definition: "x" }, { term: "Leakage" }],
    keyFigure: { label: "Fig. 3", why: "Panel b compares the methods." },
  });
  assert.equal(s.result, "AUROC 0.91 vs 0.84 (Fig. 3).");
  assert.deepEqual(s.evidence, { data: "12 cohorts, 2.1M cells", comparator: "PCA, scVI", implication: "Use PCA first." });
  assert.deepEqual(s.concepts, [{ term: "Zero-change baseline", definition: "Predicting no change." }]);
  assert.deepEqual(s.keyFigure, { label: "Figure 3", why: "Panel b compares the methods." });
  const bare = normalizeSummary({ ...old, evidence: "lots", concepts: "x", keyFigure: "the second one" });
  assert.equal(bare.evidence, undefined);
  assert.equal(bare.concepts, undefined);
  assert.equal(bare.keyFigure, undefined);
  assert.equal(normalizeSummary({ ...old, tldr: "" }), null);
});

test("reading time is for the summary or the abstract, never the whole paper", () => {
  const words = (n) => Array.from({ length: n }, () => "word").join(" ");
  assert.deepEqual(readingEstimate({ abstract: words(460) }), { minutes: 2, of: "abstract" });
  assert.deepEqual(readingEstimate({ abstract: words(100) }), { minutes: 1, of: "abstract" });
  assert.deepEqual(readingEstimate({ abstract: words(50), summary: { ...old, tldr: words(690) } }), { minutes: 3, of: "summary" });
  assert.equal(readingEstimate({}), null);
  assert.ok(summaryParts({ ...old, evidence: { data: "d" } }).includes("d"));
});
