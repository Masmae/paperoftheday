import { test } from "node:test";
import assert from "node:assert/strict";
import { clean, decodeEntities, venueName, parsePubmed, parseArxiv, parseBiorxiv, parseOpenAlex, firstPostedFromDoi } from "../scripts/lib/pick.mjs";

// Trimmed from a real efetch answer (PMID 43193634), plus a review and a collective author.
const PUBMED = `<?xml version="1.0" ?><PubmedArticleSet>
<PubmedArticle><MedlineCitation Status="Publisher" Owner="NLM"><PMID Version="1">43193634</PMID><Article PubModel="Print-Electronic"><Journal><JournalIssue CitedMedium="Internet"><PubDate><Year>2026</Year><Month>Dec</Month><Day>15</Day></PubDate></JournalIssue><Title>Nature methods</Title><ISOAbbreviation>Nat Methods</ISOAbbreviation></Journal><ArticleTitle>Generative semantic multiplexing (SemaPlex) for <i>scalable</i> multiplexed imaging.</ArticleTitle><ELocationID EIdType="doi" ValidYN="Y">10.1038/s41592-026-03343-z</ELocationID><Abstract><AbstractText Label="BACKGROUND">Ten markers over four channels (3&#x2009;&#xd7;&#x2009;3-plex) in M&#xe4;dler&#x2019;s data.</AbstractText><AbstractText Label="RESULTS">Deep learning &amp; more.</AbstractText><CopyrightInformation>&#xa9; 2026.</CopyrightInformation></Abstract><AuthorList CompleteYN="Y"><Author ValidYN="Y"><LastName>Gunawan</LastName><ForeName>Ihuan</ForeName><Initials>I</Initials><AffiliationInfo><Affiliation>UNSW.</Affiliation></AffiliationInfo></Author><Author ValidYN="Y"><LastName>Plata</LastName><ForeName>Desir&#xe9;e L</ForeName><Initials>DL</Initials></Author><Author ValidYN="Y"><CollectiveName>Human Cell Atlas Consortium</CollectiveName></Author><Author ValidYN="Y"><LastName>Zhang</LastName><Initials>W</Initials></Author></AuthorList><PublicationTypeList><PublicationType UI="D016428">Journal Article</PublicationType></PublicationTypeList><ArticleDate DateType="Electronic"><Year>2026</Year><Month>12</Month><Day>09</Day></ArticleDate></Article></MedlineCitation><PubmedData><History><PubMedPubDate PubStatus="pubmed"><Year>2026</Year><Month>12</Month><Day>16</Day></PubMedPubDate></History><ArticleIdList><ArticleId IdType="pubmed">43193634</ArticleId><ArticleId IdType="doi">10.1038/s41592-026-03343-z</ArticleId></ArticleIdList><ReferenceList><Reference><Citation>Lock, J. G.</Citation><ArticleIdList><ArticleId IdType="doi">10.1016/j.yexcr.2010.02.007</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle>
<PubmedArticle><MedlineCitation><PMID Version="1">43000001</PMID><Article><Journal><JournalIssue><PubDate><Year>2026</Year><Month>Nov</Month></PubDate></JournalIssue><Title>Nature communications</Title><ISOAbbreviation>Nat Commun</ISOAbbreviation></Journal><ArticleTitle>Single-cell foundation models: from kinetic models to deep learning.</ArticleTitle><Abstract><AbstractText>We review foundation models.</AbstractText></Abstract><AuthorList><Author><LastName>Wei</LastName><ForeName>Li</ForeName></Author></AuthorList><PublicationTypeList><PublicationType UI="D016428">Journal Article</PublicationType><PublicationType UI="D016454">Review</PublicationType></PublicationTypeList></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="doi">10.1038/s41467-026-1</ArticleId></ArticleIdList></PubmedData></PubmedArticle>
<PubmedArticle><MedlineCitation><PMID Version="1">43000002</PMID><Article><Journal><ISOAbbreviation>Cell</ISOAbbreviation></Journal><ArticleTitle>No abstract here</ArticleTitle></Article></MedlineCitation></PubmedArticle>
</PubmedArticleSet>`;

test("PubMed: full author names, decoded text, real dates, one journal name", () => {
  const [a, b, ...rest] = parsePubmed(PUBMED, "2026-12-20");
  assert.equal(rest.length, 0, "an article without an abstract is skipped");
  assert.deepEqual(a.authors, ["Ihuan Gunawan", "Desirée L Plata", "Human Cell Atlas Consortium", "W Zhang"]);
  assert.equal(a.title, "Generative semantic multiplexing (SemaPlex) for scalable multiplexed imaging");
  assert.equal(a.abstract, "Ten markers over four channels (3 × 3-plex) in Mädler’s data. Deep learning & more.");
  assert.equal(a.date, "2026-12-09", "the electronic publication date, not the day the pipeline saw it");
  assert.equal(a.venue, "Nature Methods");
  assert.equal(a.doi, "10.1038/s41592-026-03343-z", "the article's DOI, not a reference's");
  assert.equal(a.pmid, "43193634");
  assert.equal(a.nonResearch, undefined);
  assert.equal(b.nonResearch, true, "PubMed's Review type marks a review whatever its title");
  assert.equal(b.date, "2026-11-01", "month-only dates fall back to the 1st");
  assert.equal(b.venue, "Nature Communications");
});

test("entities and tags are cleaned once", () => {
  assert.equal(clean("M&#xe4;dler <b>et al.</b> &amp;amp; 0.9&#x2009;mm"), "Mädler et al. &amp; 0.9 mm");
  assert.equal(decodeEntities("&alpha;-helix &#946;-sheet &lt;5&gt; &bogus;"), "α-helix β-sheet <5> &bogus;");
});

test("journal names: abbreviations and OpenAlex names map to one name", () => {
  assert.equal(venueName("Nat Methods"), "Nature Methods");
  assert.equal(venueName("Nature Methods"), "Nature Methods");
  assert.equal(venueName("Proc Natl Acad Sci U S A"), "PNAS");
  assert.equal(venueName("bioRxiv (Cold Spring Harbor Laboratory)"), "bioRxiv");
  assert.equal(venueName("Cancer Cell"), "Cancer Cell");
});

const ARXIV = `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>ArXiv Query</title>
<entry><id>http://arxiv.org/abs/2612.12026v2</id><updated>2026-12-18T10:00:00Z</updated><published>2026-12-14T20:44:41Z</published><title>Flow matching for
  single-cell &amp; spatial data</title><summary>  We propose a model.
 </summary><author><name>Ana Ruiz</name></author><author><name>Bo Chen</name></author><arxiv:primary_category term="q-bio.QM" scheme="http://arxiv.org/schemas/atom"/><category term="q-bio.QM"/><category term="cs.LG"/></entry></feed>`;

test("arXiv: first-version date, cleaned text, primary category", () => {
  const [p] = parseArxiv(ARXIV);
  assert.equal(p.title, "Flow matching for single-cell & spatial data");
  assert.equal(p.abstract, "We propose a model.");
  assert.equal(p.date, "2026-12-14");
  assert.equal(p.url, "https://arxiv.org/abs/2612.12026v2");
  assert.deepEqual(p.authors, ["Ana Ruiz", "Bo Chen"]);
  assert.equal(p.category, "q-bio.QM");
});

test("bioRxiv: one paper per DOI (newest version), first-posted day, journal link, category filter", () => {
  const row = (v, extra = {}) => ({ title: "T", abstract: "A", authors: "Poulsen, B.; Karaman, E.", doi: "10.64898/2025.02.14.638123", date: `2026-12-1${v}`, version: String(v), category: "genomics", jatsxml: "x.xml", published: "NA", ...extra });
  const out = parseBiorxiv([row(2), row(3, { published: "10.1038/s41587-026-00001-1" }), row(1, { doi: "10.1101/2026.12.17.774975" }), row(1, { doi: "10.1101/x", category: "zoology" })],
    "biorxiv", new Set(["genomics"]));
  assert.equal(out.length, 2);
  const [a, b] = out;
  assert.equal(a.version, 3);
  assert.equal(a.date, "2026-12-13");
  assert.equal(a.firstPosted, "2025-02-14");
  assert.equal(a.publishedDoi, "10.1038/s41587-026-00001-1");
  assert.deepEqual(a.authors, ["Poulsen, B.", "Karaman, E."]);
  assert.equal(b.firstPosted, "2026-12-17");
  assert.equal(b.publishedDoi, undefined);
  assert.equal(firstPostedFromDoi("10.1101/123456"), null);
});

test("OpenAlex: abstract rebuilt from the inverted index, reviews skipped, venue mapped", () => {
  const out = parseOpenAlex([
    { type: "article", title: "scGPT", doi: "https://doi.org/10.1038/s41592-024-02201-0", abstract_inverted_index: { "Generative": [0], "pretraining": [1], "works.": [2] },
      authorships: [{ author: { display_name: "Haotian Cui" } }], primary_location: { source: { display_name: "Nature Methods" } }, publication_date: "2024-02-26", publication_year: 2024, cited_by_count: 900, id: "W1" },
    { type: "review", title: "A review", abstract_inverted_index: { "x": [0] } },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].abstract, "Generative pretraining works.");
  assert.equal(out[0].doi, "10.1038/s41592-024-02201-0");
  assert.equal(out[0].venue, "Nature Methods");
  assert.equal(out[0].classic, true);
});
