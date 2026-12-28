import { test } from "node:test";
import assert from "node:assert/strict";
import { bibtex, ris, citeKey, splitName, bibtexAll, citation } from "../js/cite.js";

const preprint = {
  title: "Cell-oriented virtual spatial transcriptomics from H&E slides: 100% of cells_v2",
  authors: ["Shah, Y.", "Luo, T.", "Ho, C.-S."], authorCount: 3, venue: "medRxiv", preprint: true,
  date: "2026-12-21", doi: "10.64898/2026.12.18.26370668", url: "https://doi.org/10.64898/2026.12.18.26370668",
  abstract: "Spatial transcriptomics maps tissue.",
};
const article = {
  title: "Mapping single-cell data to reference atlases by transfer learning", authors: ["Mohammad Lotfollahi", "Ludwig van Beethoven", "Zhao Z"], authorCount: 14,
  venue: "Nature Biotechnology", preprint: false, date: "2021-08-30", year: 2021, doi: "10.1038/s41587-021-01001-7", url: "https://doi.org/10.1038/s41587-021-01001-7",
};
const arxiv = { title: "Caduceus: Bi-Directional Equivariant Long-Range DNA Sequence Modeling", authors: ["Yair Schiff"], authorCount: 1, venue: "arXiv", preprint: true, date: "2024-03-05", doi: null, url: "https://arxiv.org/abs/2403.03234v2" };

test("names split into family and given, whatever the source's format", () => {
  assert.deepEqual(splitName("Shah, Y."), { family: "Shah", given: "Y." });
  assert.deepEqual(splitName("Mohammad Lotfollahi"), { family: "Lotfollahi", given: "Mohammad" });
  assert.deepEqual(splitName("Ludwig van Beethoven"), { family: "van Beethoven", given: "Ludwig" });
  assert.deepEqual(splitName("Zhao Z"), { family: "Zhao", given: "Z." });
  assert.deepEqual(splitName("de Vaan M"), { family: "de Vaan", given: "M." });
  assert.deepEqual(splitName("Tabula Sapiens Consortium"), { family: "Consortium", given: "Tabula Sapiens" });
});

test("BibTeX: preprints are @misc, journals @article, special characters escaped, cut lists end in 'and others'", () => {
  const b = bibtex(preprint);
  assert.match(b, /^@misc\{shah2026cell,\n/);
  assert.match(b, /title = \{Cell-oriented virtual spatial transcriptomics from H\\&E slides: 100\\% of cells\\_v2\}/);
  assert.match(b, /author = \{Shah, Y\. and Luo, T\. and Ho, C\.-S\.\}/);
  assert.match(b, /howpublished = \{medRxiv\}/);
  assert.match(b, /doi = \{10\.64898\/2026\.12\.18\.26370668\}/);
  assert.match(b, /\n\}\n$/);
  const a = bibtex(article);
  assert.match(a, /^@article\{lotfollahi2021mapping,/);
  assert.match(a, /journal = \{Nature Biotechnology\}/);
  assert.match(a, /year = \{2021\}/);
  assert.match(a, /and Zhao, Z\. and others\}/, "14 authors, 3 stored");
  assert.match(bibtex(arxiv), /eprint = \{2403\.03234\},\n  archivePrefix = \{arXiv\}/);
});

test("RIS: one tag per line, CRLF, one AU per author, ER last", () => {
  const r = ris(article);
  const lines = r.split("\r\n");
  assert.equal(lines[0], "TY  - JOUR");
  assert.deepEqual(lines.filter((l) => l.startsWith("AU")), ["AU  - Lotfollahi, Mohammad", "AU  - van Beethoven, Ludwig", "AU  - Zhao, Z."]);
  assert.ok(lines.includes("JO  - Nature Biotechnology"));
  assert.ok(lines.includes("PY  - 2021"));
  assert.ok(lines.includes("DO  - 10.1038/s41587-021-01001-7"));
  assert.equal(lines.at(-2), "ER  -");
  assert.ok(ris(preprint).startsWith("TY  - GEN\r\n"));
  assert.ok(ris(preprint).includes("M3  - Preprint"));
});

test("batch export keeps keys unique", () => {
  const out = bibtexAll([preprint, { ...preprint, title: "Cell types in space" }]);
  assert.match(out, /@misc\{shah2026cell,/);
  assert.match(out, /@misc\{shah2026cellb,/);
  assert.equal(citeKey({ title: "On", authors: [] , date: "2026-01-01"}), "paper2026");
});

test("the short citation says et al. when authors were cut", () => {
  assert.equal(citation(article), "Mohammad Lotfollahi, Ludwig van Beethoven, Zhao Z et al. (2021). Mapping single-cell data to reference atlases by transfer learning. Nature Biotechnology. https://doi.org/10.1038/s41587-021-01001-7");
  assert.match(citation(preprint), /^Shah, Y\., Luo, T\., Ho, C\.-S\. \(2026\)\. .* medRxiv \(preprint\)\. https:\/\/doi\.org\//);
});
