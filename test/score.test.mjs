import { test } from "node:test";
import assert from "node:assert/strict";
import { score, pickOrder, strongAI, isRevised, validSummary } from "../scripts/lib/pick.mjs";

const LONG = " The study profiles thousands of samples across tissues and reports consistent effects in each cohort.".repeat(5);
const paper = (title, abstract, extra = {}) => ({ title, abstract: abstract + LONG, venue: "bioRxiv", preprint: true, ...extra });

test("words inside other words don't count as AI terms", () => {
  const p = paper("Single-cell transcriptomic atlas of neurodegenerative and regenerative tissue",
    "We profile single-cell RNA-seq of neurodegenerative disease. Reagents and desmoplastic stroma were characterised; batch correction was applied.");
  const s = score(p);
  assert.ok(!s.reasons.includes("generative model"), "neurodegenerative is not generative");
  assert.ok(!s.reasons.includes("AI agents"), "reagents are not AI agents");
  assert.ok(!s.reasons.includes("proteins"), "desmoplastic is not ESM");
  assert.equal(s.ai, 0);
  assert.ok(s.score <= 8, `a single-cell paper with no AI must miss the cut-off (got ${s.score})`);
});

test("a real AI x single-cell paper clears the cut-off and names its methods", () => {
  const s = score(paper("A foundation model for single-cell transcriptomics",
    "We pretrained a transformer on 30 million cells. It generalizes zero-shot to unseen tissues. Code is available at github.com/x/y."));
  assert.ok(s.score > 8);
  assert.ok(s.reasons.includes("foundation model"));
  assert.ok(s.reasons.includes("single-cell"));
  assert.ok(s.aiInTitle);
});

test("ESM protein models still count, case-sensitively", () => {
  assert.ok(score(paper("Fine-tuning ESM-2 for enzyme function", "We adapt ESM2 embeddings with deep learning.")).reasons.includes("proteins"));
  assert.ok(score(paper("ESMFold structures at scale", "Deep learning structure prediction.")).reasons.includes("proteins"));
});

test("AI agents need an AI context; 'agents' alone (therapeutic agents) doesn't count", () => {
  assert.ok(score(paper("LLM agents for automated single-cell analysis", "Autonomous agents built on a language model.")).reasons.includes("AI agents"));
  assert.ok(!score(paper("Chemotherapeutic agents reshape the tumour transcriptome", "Antiviral agents were tested.")).reasons.includes("AI agents"));
});

test("title penalties: a correction notice is penalised, batch correction is not", () => {
  const base = "Deep learning on single-cell RNA-seq data with a transformer.";
  const method = score(paper("Deep learning batch correction for single-cell transcriptomics", base));
  const notice = score(paper("Correction to: Deep learning for single-cell transcriptomics", base));
  assert.ok(method.score - notice.score >= 10, `${method.score} vs ${notice.score}`);
  assert.ok(score(paper("Author Correction: A transformer for single-cell data", base)).score < method.score - 10);
});

test("'prospective' alone is not wet-lab validation", () => {
  const s = score(paper("Deep learning for single-cell prognosis", "A prospective cohort of patients was profiled with a transformer."));
  assert.ok(!s.reasons.includes("wet-lab validated"));
  assert.ok(score(paper("Deep learning for single-cell prognosis", "We prospectively validated the transformer on new patients.")).reasons.includes("validated"));
});

test("the journal bonus applies to OpenAlex full names and PubMed abbreviations alike", () => {
  const abs = "A deep learning model with a transformer for single-cell transcriptomics.";
  const pre = score(paper("Model X for cells", abs)).score;
  assert.equal(score(paper("Model X for cells", abs, { venue: "Nature Methods" })).score, pre + 4);
  assert.equal(score(paper("Model X for cells", abs, { venue: "Nat Methods" })).score, pre + 4);
});

test("without the curator, papers with a strong AI angle lead", () => {
  const weak = { ...paper("Pan-cancer proteomic map of 949 human cell lines", "Proteomics with deep learning once."), ...score(paper("Pan-cancer proteomic map of 949 human cell lines", "Proteomics with deep learning once.")) };
  const strong = { ...paper("A language model of gene regulation", "x"), ...score(paper("A language model of gene regulation", "Single-cell transcriptomics.")) };
  assert.equal(strongAI(weak), false);
  assert.equal(strongAI(strong), true);
  assert.equal(pickOrder([weak, strong], null)[0], strong);
  // The curator's choice wins when it answered.
  assert.equal(pickOrder([weak, strong], { pick: 0, runner_ups: [1] })[0], weak);
});

test("a revision of an old preprint is recognised", () => {
  assert.equal(isRevised({ preprint: true, version: 3, firstPosted: "2025-02-14" }, "2026-12-19"), true);
  assert.equal(isRevised({ preprint: true, version: 2, firstPosted: "2026-12-10" }, "2026-12-19"), false);
  assert.equal(isRevised({ preprint: true, version: 1, firstPosted: "2025-02-14" }, "2026-12-19"), false);
});

test("a summary missing any of its six parts is rejected", () => {
  const ok = { tldr: "a", background: "b", approach: "c", findings: ["d"], why: "e", limitations: "f" };
  assert.equal(validSummary(ok), true);
  for (const k of Object.keys(ok)) assert.equal(validSummary({ ...ok, [k]: undefined }), false, k);
  assert.equal(validSummary({ ...ok, findings: [] }), false);
});
