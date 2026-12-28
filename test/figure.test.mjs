import { test } from "node:test";
import assert from "node:assert/strict";
import { jatsFigures, jatsLicense, biorxivImage, pmcImage, arxivFigures, arxivLicense, chooseFigure, figureRecord, figureLabel, licenseFrom } from "../scripts/lib/figure.mjs";

// Trimmed from a real medRxiv JATS file.
const MEDRXIV = `<article article-type="article"><front><permissions><license license-type="creative-commons" xlink:href="http://creativecommons.org/licenses/by-nc-nd/4.0/" hwp:id="license-1"><p>This work is licensed under CC BY-NC-ND 4.0.</p></license></permissions></front><body>
<fig id="fig1" position="float" fig-type="figure" hwp:id="F1"><label>Figure 1</label><caption hwp:id="caption-1"><title hwp:id="title-8">Overview of the pan-cancer Visium HD dataset.</title><p hwp:id="p-26">(A) Cohort &amp; tissue types.</p></caption><graphic xlink:href="26370668v1_fig1" position="float"/></fig>
<fig id="fig2" position="float" fig-type="figure" hwp:id="F2"><label>Figure 2</label><caption hwp:id="caption-2"><title hwp:id="title-9">Model design and transcriptome-wide performance.</title><p hwp:id="p-27">(A) Each prediction is centred on a <italic>segmented</italic> nucleus.</p></caption><graphic xlink:href="26370668v1_fig2" position="float"/></fig>
<fig id="figs1" position="float" fig-type="figure" hwp:id="F6"><label>Supplementary Figure 1</label><caption><title>Concordance of GSEA results.</title></caption><graphic xlink:href="26370668v1_figs1"/></fig>
</body></article>`;
const JATS_URL = "https://www.medrxiv.org/content/early/2026/12/21/2026.12.18.26370668.source.xml";

// Trimmed from a real Europe PMC open-access XML file.
const EPMC = `<article><front><permissions><license><license-p><bold>Open Access</bold> This article is distributed under the terms of the Creative Commons Attribution 4.0 International License (<ext-link xlink:href="http://creativecommons.org/licenses/by/4.0/">http://creativecommons.org/licenses/by/4.0/</ext-link>).</license-p></license></permissions></front><body>
<fig id="Fig1" position="float"><label>Fig. 1</label><caption><p>(Sub) Neural network architecture of DeepImpute.</p></caption><alternatives><graphic content-type="image" id="MO1" xlink:href="13059_2019_1837_Fig1_HTML.jpg"><?cloudpmc-path blobs/c43b/6798445/514df2426c51/13059_2019_1837_Fig1_HTML.jpg?></graphic><graphic content-type="thumb" xlink:href="13059_2019_1837_Fig1_HTML.gif"><?cloudpmc-path blobs/c43b/6798445/aaaa/13059_2019_1837_Fig1_HTML.gif?></graphic></alternatives></fig>
<fig id="Fig2" position="float"><label>Fig. 2</label><caption><p>Accuracy comparison between DeepImpute and other methods.</p></caption><graphic xlink:href="13059_2019_1837_Fig2_HTML.jpg"/></fig>
</body></article>`;

// Trimmed from a real arXiv HTML (LaTeXML) page.
const ARXIV = `<html><body><div id="infobox" class="infobox"><a id="license-tr" href="https://info.arxiv.org/help/license/index.html#licenses-available">
    License: CC BY 4.0
  </a></div><article>
<figure id="S1.F1" class="ltx_figure"><object type="image/svg+xml" data="2612.39780v1/figure_1.svg" id="S1.F1.g1" class="ltx_graphics"></object>
<figcaption class="ltx_caption ltx_centering"><span class="ltx_tag ltx_tag_figure">Figure 1: </span><span id="S1.F1.6" class="ltx_text ltx_font_bold">What language-model agents can infer from weights alone.</span>
<span class="ltx_text ltx_font_bold">(a)</span> An LLM inspects the scrambled weights.</figcaption></figure>
<figure id="S3.F2" class="ltx_figure"><img src="x2.png" class="ltx_graphics" alt="Refer to caption"><figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">Figure 2: </span>Clade accuracy with more references.</figcaption></figure>
<figure id="S3.T1" class="ltx_table"><figcaption><span class="ltx_tag ltx_tag_table">Table 1: </span>Not a figure.</figcaption></figure>
</article></body></html>`;

test("figure labels are normalized, supplementary ones keep an S", () => {
  assert.equal(figureLabel("Fig. 2"), "Figure 2");
  assert.equal(figureLabel("FIGURE 3."), "Figure 3");
  assert.equal(figureLabel("Supplementary Figure 1"), "Figure S1");
  assert.equal(figureLabel("Figure S4"), "Figure S4");
  assert.equal(figureLabel("Table 1"), null);
});

test("bioRxiv/medRxiv JATS: label, title, caption, image URL and licence", () => {
  const figs = jatsFigures(MEDRXIV, (f) => biorxivImage(JATS_URL, f.hwpId));
  assert.deepEqual(figs.map((f) => f.label), ["Figure 1", "Figure 2", "Figure S1"]);
  assert.equal(figs[1].title, "Model design and transcriptome-wide performance.");
  assert.equal(figs[1].caption, "(A) Each prediction is centred on a segmented nucleus.");
  assert.equal(figs[0].caption, "(A) Cohort & tissue types.");
  assert.equal(figs[1].image, "https://www.medrxiv.org/content/medrxiv/early/2026/12/21/2026.12.18.26370668/F2.large.jpg");
  assert.deepEqual(jatsLicense(MEDRXIV), { name: "CC BY-NC-ND 4.0", url: "https://creativecommons.org/licenses/by-nc-nd/4.0/", open: true });
  assert.equal(biorxivImage("https://example.org/x.xml", "F1"), null);
});

test("Europe PMC: the full-size image from the cloudpmc path (never the thumbnail), licence from the text", () => {
  const figs = jatsFigures(EPMC, (f) => pmcImage(f.body));
  assert.equal(figs[0].label, "Figure 1");
  assert.equal(figs[0].image, "https://cdn.ncbi.nlm.nih.gov/pmc/blobs/c43b/6798445/514df2426c51/13059_2019_1837_Fig1_HTML.jpg");
  assert.equal(figs[1].image, null, "no cloudpmc path: no image, so the app links instead");
  assert.equal(jatsLicense(EPMC).name, "CC BY 4.0");
});

test("arXiv HTML: figures only (not tables), images resolved, licence from the header", () => {
  const figs = arxivFigures(ARXIV, "https://arxiv.org/html/2612.39780");
  assert.deepEqual(figs.map((f) => f.label), ["Figure 1", "Figure 2"]);
  assert.equal(figs[0].image, "https://arxiv.org/html/2612.39780v1/figure_1.svg");
  assert.equal(figs[0].title, "What language-model agents can infer from weights alone.");
  assert.equal(figs[0].caption, "(a) An LLM inspects the scrambled weights.");
  assert.equal(figs[1].image, "https://arxiv.org/html/2612.39780/x2.png");
  assert.deepEqual(arxivLicense(ARXIV), { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", open: true });
  assert.equal(arxivLicense("<a>License: arXiv.org perpetual non-exclusive license</a>").open, false);
});

test("the key figure: the one the summary named, else the second main figure; embedded only when openly licensed", () => {
  const figs = jatsFigures(MEDRXIV, (f) => biorxivImage(JATS_URL, f.hwpId));
  assert.equal(chooseFigure(figs, "Fig. 1").label, "Figure 1");
  assert.equal(chooseFigure(figs).label, "Figure 2");
  assert.equal(chooseFigure(figs, "Figure 9").label, "Figure 2");
  assert.equal(chooseFigure([]), null);
  const meta = { source: "medRxiv", link: "https://doi.org/x", credit: "Shah et al., medRxiv 2026" };
  const open = figureRecord(figs[1], { ...meta, license: jatsLicense(MEDRXIV) });
  assert.equal(open.embed, true);
  assert.equal(open.image, figs[1].image);
  assert.equal(open.license.name, "CC BY-NC-ND 4.0");
  const closed = figureRecord(figs[1], { ...meta, license: { name: "arXiv licence", open: false } });
  assert.equal(closed.embed, false);
  assert.equal(closed.image, undefined, "an unclear licence is linked, not embedded");
  assert.equal(closed.link, "https://doi.org/x");
  assert.equal(figureRecord(figs[1], { ...meta, license: null }).embed, false);
});

test("licences from bioRxiv's API values", () => {
  assert.equal(licenseFrom("cc_by").name, "CC BY 4.0");
  assert.equal(licenseFrom("cc_by_nc_nd").url, "https://creativecommons.org/licenses/by-nc-nd/4.0/");
  assert.equal(licenseFrom("cc0").name, "CC0 1.0");
  assert.equal(licenseFrom("cc_no"), null);
  assert.equal(licenseFrom("none"), null);
});
