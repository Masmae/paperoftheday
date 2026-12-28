// The pure parts of the daily pick, kept apart from the network so they can be tested
// (npm test): cleaning and parsing source data, journal names, scoring, and recognising a
// paper that was already served (other arXiv version, journal version of a preprint, same title).

// ---------------------------------------------------------------- text

const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", thinsp: " ", ensp: " ", emsp: " ",
  ndash: "–", mdash: "—", minus: "−", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  times: "×", plusmn: "±", deg: "°", micro: "µ", middot: "·", le: "≤", ge: "≥",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", kappa: "κ", lambda: "λ", mu: "μ", sigma: "σ", tau: "τ",
};

/** Decodes HTML/XML character references (&#xe4; &#228; &amp; …) once. */
export const decodeEntities = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== "#") return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
  const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  try { return String.fromCodePoint(n); } catch { return m; }
});

/** Plain text: tags removed, entities decoded, whitespace collapsed. */
export const clean = (s) => decodeEntities(String(s ?? "").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- journals

// PubMed gives ISO abbreviations ("Nat Methods") and OpenAlex full names ("Nature Methods"):
// show one name per journal, and let the journal bonus apply to both.
const JOURNALS = {
  "nat methods": "Nature Methods", "nat biotechnol": "Nature Biotechnology", "nat genet": "Nature Genetics",
  "nat mach intell": "Nature Machine Intelligence", "nat biomed eng": "Nature Biomedical Engineering",
  "nat commun": "Nature Communications", "cell syst": "Cell Systems", "cell genom": "Cell Genomics",
  "genome biol": "Genome Biology", "genome res": "Genome Research", "nucleic acids res": "Nucleic Acids Research",
  "mol syst biol": "Molecular Systems Biology", "sci adv": "Science Advances",
  "proc natl acad sci u s a": "PNAS", "proceedings of the national academy of sciences": "PNAS",
  "proceedings of the national academy of sciences of the united states of america": "PNAS",
  "science (new york, n.y.)": "Science", nature: "Nature", cell: "Cell",
  "biorxiv (cold spring harbor laboratory)": "bioRxiv", "medrxiv (cold spring harbor laboratory)": "medRxiv",
  "arxiv (cornell university)": "arXiv",
};
// The full names themselves, in any case ("Genome biology" → "Genome Biology").
for (const name of new Set(Object.values(JOURNALS))) JOURNALS[name.toLowerCase()] = name;
export const venueName = (v) => { const s = String(v ?? "").replace(/\s+/g, " ").trim(); return JOURNALS[s.toLowerCase()] ?? s; };

// ---------------------------------------------------------------- keys and dedupe

/** One key per paper whatever the source: a lower-case DOI, or arxiv:<id> without the version. */
export function normKey(k) {
  const s = String(k ?? "").trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
  const arxiv = s.match(/^(?:https?:\/\/)?(?:export\.)?arxiv\.org\/(?:abs|pdf|html)\/(.+?)(?:v\d+)?(?:\.pdf)?\/?$/) ?? s.match(/^10\.48550\/arxiv\.(.+?)(?:v\d+)?$/);
  return arxiv ? `arxiv:${arxiv[1]}` : s;
}
export const keyOf = (p) => normKey(p.doi ?? p.url);

/** A title reduced to letters and digits, to catch the same paper under another DOI. Short titles don't count. */
export function titleKey(t) {
  const k = String(t ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return k.length >= 30 ? k : null;
}

/** What has been served already, from the published day records. */
export function seenFrom(records) {
  const keys = new Set(), titles = new Set();
  for (const rec of records) {
    for (const p of [rec.paper, ...(rec.also ?? [])]) {
      if (!p) continue;
      keys.add(keyOf(p));
      if (p.publishedDoi) keys.add(normKey(p.publishedDoi));
      const t = titleKey(p.title);
      if (t) titles.add(t);
    }
  }
  return { keys, titles };
}
/** Served before: same key (any arXiv version), the journal version of a served preprint (or the reverse), or the same title. */
export const isSeen = (p, seen) => seen.keys.has(keyOf(p)) || (!!p.publishedDoi && seen.keys.has(normKey(p.publishedDoi)))
  || (!!titleKey(p.title) && seen.titles.has(titleKey(p.title)));

/** Merges papers into a pool keyed by `keyOf`, skipping ones already there under another key (same title or journal version). */
export function addToPool(byKey, papers, extra = {}) {
  const titles = new Set([...byKey.values()].map((p) => titleKey(p.title)).filter(Boolean));
  const linked = new Set([...byKey.values()].map((p) => p.publishedDoi && normKey(p.publishedDoi)).filter(Boolean));
  let added = 0;
  for (const p of papers) {
    if (!p.title || !p.abstract) continue;
    const k = keyOf(p), t = titleKey(p.title);
    if (byKey.has(k) || (t && titles.has(t)) || linked.has(k) || (p.publishedDoi && byKey.has(normKey(p.publishedDoi)))) continue;
    byKey.set(k, { ...p, ...extra });
    if (t) titles.add(t);
    if (p.publishedDoi) linked.add(normKey(p.publishedDoi));
    added++;
  }
  return added;
}

// ---------------------------------------------------------------- sources

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");
const tagIn = (s, t) => clean((s.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)) ?? [])[1]);
function xmlDate(block) {
  if (!block) return null;
  const y = tagIn(block, "Year");
  if (!/^\d{4}$/.test(y)) return null;
  const m = tagIn(block, "Month"), d = parseInt(tagIn(block, "Day"), 10);
  const month = /^\d+$/.test(m) ? parseInt(m, 10) : MONTHS[m.slice(0, 3).toLowerCase()] ?? 1;
  return `${y}-${pad(month)}-${pad(d || 1)}`;
}

// PubMed publication types that aren't original research.
const NON_RESEARCH = new Set(["review", "systematic review", "meta-analysis", "editorial", "comment", "news", "letter to the editor",
  "published erratum", "retraction of publication", "retracted publication", "expression of concern", "case reports",
  "biography", "historical article", "interview", "lecture", "practice guideline", "guideline", "consensus development conference"]);

/** PubMed efetch XML → papers. Full author names, decoded text, the real publication date, and publication types. */
export function parsePubmed(xml, fallbackDate) {
  const out = [];
  for (const art of String(xml).split("<PubmedArticle>").slice(1)) {
    const tag = (t) => tagIn(art, t);
    const abstract = [...art.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map((m) => clean(m[1])).filter(Boolean).join(" ");
    if (!abstract) continue;
    const doi = (art.match(/<ELocationID EIdType="doi"[^>]*>([^<]+)<\/ELocationID>/) ?? art.match(/<ArticleId IdType="doi">([^<]+)<\/ArticleId>/) ?? [])[1]?.trim() ?? null;
    const pmid = tag("PMID");
    const authors = [...(art.match(/<AuthorList[\s\S]*?<\/AuthorList>/)?.[0] ?? "").matchAll(/<Author\b[^>]*>([\s\S]*?)<\/Author>/g)].map(([, a]) => {
      const last = tagIn(a, "LastName"), first = tagIn(a, "ForeName") || tagIn(a, "Initials");
      return last ? (first ? `${first} ${last}` : last) : tagIn(a, "CollectiveName");
    }).filter(Boolean);
    const types = [...art.matchAll(/<PublicationType\b[^>]*>([^<]+)<\/PublicationType>/g)].map((m) => clean(m[1]));
    const date = xmlDate(art.match(/<ArticleDate\b[\s\S]*?<\/ArticleDate>/)?.[0]) ?? xmlDate(art.match(/<PubDate>[\s\S]*?<\/PubDate>/)?.[0])
      ?? xmlDate(art.match(/<PubMedPubDate PubStatus="pubmed">[\s\S]*?<\/PubMedPubDate>/)?.[0]) ?? fallbackDate;
    out.push({
      title: tag("ArticleTitle").replace(/\.$/, ""), abstract, authors,
      venue: venueName(tag("ISOAbbreviation") || tag("Title")), category: null, date,
      doi, url: doi ? `https://doi.org/${doi}` : `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`, preprint: false, pmid,
      types, ...(types.some((t) => NON_RESEARCH.has(t.toLowerCase())) ? { nonResearch: true } : {}),
    });
  }
  return out;
}

/** arXiv Atom feed → papers (`date` = first version). The id keeps its version; `keyOf` drops it. */
export function parseArxiv(xml) {
  const out = [];
  for (const entry of String(xml).split("<entry>").slice(1)) {
    const tag = (t) => tagIn(entry, t);
    out.push({
      title: tag("title"), abstract: tag("summary"),
      authors: [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => clean(m[1])),
      venue: "arXiv", category: (entry.match(/<arxiv:primary_category[^>]*term="([^"]+)"/) ?? entry.match(/term="([^"]+)"/) ?? [])[1] ?? null,
      date: tag("published").slice(0, 10), doi: null, url: tag("id").replace("http://", "https://"), preprint: true,
    });
  }
  return out;
}

/** bioRxiv/medRxiv DOIs (10.1101/2025.02.14.638123) carry the day the first version was posted. */
export function firstPostedFromDoi(doi) {
  const m = String(doi ?? "").match(/^10\.(?:1101|64898)\/(\d{4})\.(\d{2})\.(\d{2})\./);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** bioRxiv/medRxiv "details" rows → papers, one per DOI (the newest version wins). */
export function parseBiorxiv(rows, server, categories = null) {
  const byDoi = new Map();
  for (const p of rows ?? []) {
    if (categories && !categories.has(String(p.category).toLowerCase())) continue;
    const version = parseInt(p.version, 10) || 1;
    const prev = byDoi.get(p.doi);
    if (prev && prev.version >= version) continue;
    const published = p.published && p.published !== "NA" ? String(p.published).trim() : null;
    byDoi.set(p.doi, {
      title: clean(p.title), abstract: clean(p.abstract),
      authors: clean(p.authors).split(";").map((a) => a.trim()).filter(Boolean),
      venue: server === "medrxiv" ? "medRxiv" : "bioRxiv", category: p.category, date: p.date,
      doi: p.doi, url: `https://doi.org/${p.doi}`, preprint: true, jatsxml: p.jatsxml || null,
      version, firstPosted: firstPostedFromDoi(p.doi), ...(published ? { publishedDoi: published } : {}), ...(p.license ? { license: p.license } : {}),
    });
  }
  return [...byDoi.values()];
}

/** OpenAlex works → classic papers (reviews and other non-articles skipped). */
export function parseOpenAlex(results) {
  const out = [];
  for (const w of results ?? []) {
    if (w.type && w.type !== "article") continue;
    const words = [];
    for (const [word, positions] of Object.entries(w.abstract_inverted_index ?? {})) for (const i of positions) words[i] = word;
    const abstract = clean(words.join(" "));
    if (!abstract) continue;
    const doi = w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//, "") : null;
    const arxiv = /^10\.48550\/arxiv\./i.test(doi ?? "");      // OpenAlex sometimes names an index (PubMed) as an arXiv paper's source
    out.push({
      title: clean(w.title), abstract,
      authors: (w.authorships ?? []).map((a) => clean(a.author?.display_name)).filter(Boolean),
      venue: arxiv ? "arXiv" : venueName(w.primary_location?.source?.display_name ?? "Journal"), category: null, date: w.publication_date,
      doi, url: doi ? `https://doi.org/${doi}` : w.id, preprint: false,
      classic: true, citations: w.cited_by_count, year: w.publication_year,
    });
  }
  return out;
}

// ---------------------------------------------------------------- scoring

// [pattern(s), weight, label shown on the paper]. Every term is matched as a whole word (or a
// word start for stems), so "neurodegenerative" isn't "generative" and "reagents" aren't AI agents.
export const AI_TERMS = [
  [/\bfoundation models?\b/i, 4, "foundation model"],
  [/\b(large )?language models?\b|\bLLMs?\b/i, 3, "language model"],
  [/\btransformers?\b/i, 2, "transformer"],
  [/\bdeep learning\b|\bdeep neural\b|\bneural networks?\b/i, 2, "deep learning"],
  [/\bgenerative\b|\bdiffusion models?\b|\bflow matching\b/i, 2, "generative model"],
  [/\bgraph neural\b|\bGNNs?\b/i, 2, "graph neural network"],
  [/\bcontrastive\b|\bself-supervised\b|\brepresentation learning\b/i, 2, "representation learning"],
  [/\b[Mm]achine[- ][Ll]earning\b|\b[Aa]rtificial [Ii]ntelligence\b|\bAI\b/, 1, "AI"],
  [/\bagentic\b|\b(AI|LLM|language[- ]model|autonomous|multi-?agent) agents?\b|\bmulti-agent\b/i, 1, "AI agents"],
  [/\bzero-shot\b|\bfew-shot\b|\bin-context\b/i, 2, "zero-shot"],
];
export const BIO_TERMS = [
  [/\bsingle[- ](cell|nucleus)\b/i, 3, "single-cell"], [/transcriptom/i, 3, "transcriptomics"], [/\bmulti-?omic|\bmultimodal omics\b/i, 3, "multiomics"],
  [/\bspatial(ly resolved)? (transcriptom|omics|proteom)/i, 3, "spatial omics"], [/\bperturb/i, 2, "perturbation"],
  [/\bgene regulatory\b|\bregulatory networks?\b/i, 2, "gene regulation"], [/\bchromatin\b|\bATAC\b|\bepigenom/i, 2, "epigenomics"], [/\bproteom/i, 2, "proteomics"],
  [[/\bprotein (structure|design|language)|\bAlphaFold|\bRoseTTAFold/i, /\bESM(?:-?\d\w*|Fold)?\b/], 3, "proteins"],
  [/\bvirtual cells?\b|\bcell atlas/i, 3, "cell atlas"],
  [/\bCRISPR/i, 1, "CRISPR"], [/\bRNA-seq\b|\bscRNA/i, 2, "RNA-seq"], [/genom/i, 1, "genomics"], [/\bdrug (discovery|design)\b|\bmolecule generation\b/i, 2, "drug discovery"],
];
export const VENUE_BONUS = {
  Nature: 5, Science: 5, Cell: 5, "Nature Methods": 4, "Nature Biotechnology": 4, "Nature Genetics": 4, "Nature Machine Intelligence": 4,
  "Nature Biomedical Engineering": 3, "Cell Systems": 3, "Cell Genomics": 3, "Genome Biology": 3, "Nature Communications": 2, "Science Advances": 2,
};
// Title red flags ("batch correction" is a method, "Correction to: …" is a notice).
const DOWNWEIGHT = [
  [/\b(review|survey|perspective|commentary|protocol|tutorial|primer)\b/i, -5],
  [/\bsystematic review\b|\bmeta-analys[ie]s\b|\bbibliometric\b|\bscoping review\b/i, -10],
  [/\bcase reports?\b|\berratum\b|\bcorrigendum\b|\bretraction\b|^(author |publisher )?correction\b|\bcorrection to\b/i, -12],
];
// Whole-text quality signals: [pattern, points, why] — rewards general, rigorous,
// reusable advances; penalises narrow or low-novelty work.
const QUALITY = [
  [/github\.com|\bcode (is |are )?(publicly |freely )?available\b|\bopen[- ]source\b|zenodo|huggingface/i, 2, "code released"],
  [/\bfoundation models?\b|\bpre-?train(ed|ing) on\b|\bmillions? of cells\b|\batlas[- ]scale\b|\blarge[- ]scale\b/i, 2, "scale"],
  [/\bzero-shot\b|\bgenerali[sz](e|es|ation|ability|able|ing)\b|\btransfer(s|red)? (across|to)\b|\bout-of-distribution\b|\bunseen (cell|tissue|species|perturbation|disease|patient)/i, 2, "generalizes"],
  [/\bindependent (cohort|dataset)s?\b|\bexternal validation\b|\bacross \d+ (datasets|tissues|species|cohorts)\b|\bbenchmark(ed|ing)? against\b|\bprospective(ly)? (validat|evaluat|test)/i, 1, "validated"],
  [/\bexperimental(ly)? validat|\bwet[- ]lab\b|\bin vitro validation\b|\bCRISPR (screen|validation)/i, 2, "wet-lab validated"],
  [/\b(we|our) (introduce|present|develop) (a |an )?(new|novel|first)\b|\bfirst (method|model|framework|atlas)\b/i, 1, "new method"],
  [/\bnomograms?\b|\bradiomic|\bprognostic (signature|model|gene)|\brisk (score|signature) for\b|\bimmune-related gene signature\b|\bhub genes?\b|\bWGCNA\b/i, -8, null],
  [/\bweb ?server\b|\bdatabase\b|\bR package\b|\bShiny\b|\bonline (tool|platform)\b|\bknowledge ?base\b/i, -3, null],
  [/\b(predict|classif)\w* .{0,40}(patients|diagnosis|prognosis|survival) (using|with|based on) (machine learning|deep learning)\b/i, -4, null],
  [/\bin silico (analysis|study) of\b|\bbioinformatics analysis (of|reveals)\b|\bidentification of (key|hub) genes\b/i, -6, null],
  [/\bsingle[- ]cent(er|re)\b|\bretrospective (study|cohort) of \d{2,3} patients\b/i, -4, null],
];

const matches = (re, text) => (Array.isArray(re) ? re.some((r) => r.test(text)) : re.test(text));
const LANDMARK = /\bAlphaFold|\bRoseTTAFold|\bprotein design\b|\bde novo (protein|binder|enzyme)|\bvirtual cells?\b|\bfoundation models?\b/i;

/**
 * Relevance score. `ai` is the AI weight and `aiInTitle` whether the title itself names an AI
 * method (the score-only fallback needs one of them); `reasons` are the labels shown as "Matched on".
 */
export function score(p) {
  const text = `${p.title} ${p.title} ${p.abstract}`;   // title counts double
  const hits = (terms, t = text) => terms.filter(([re]) => matches(re, t));
  const ai = hits(AI_TERMS), bio = hits(BIO_TERMS);
  const sum = (list) => list.reduce((s, [, w]) => s + w, 0);
  const aiWeight = sum(ai);
  let s = Math.min(aiWeight, 8) + Math.min(sum(bio), 8);
  if (ai.length && bio.length) s += 4;                         // the sweet spot: AI *and* omics/biotech
  else if (!ai.length && !LANDMARK.test(text)) s -= 10;        // no AI angle and not landmark biotech: out
  s += Math.min(VENUE_BONUS[venueName(p.venue)] ?? 0, Math.max(0, aiWeight));   // a big journal helps only if there's AI in it
  for (const [re, w] of DOWNWEIGHT) if (re.test(p.title)) s += w;
  if (p.abstract.length < 400) s -= 3;
  if (p.classic) s += Math.min(6, 2 * Math.log10(Math.max(1, p.citations)));   // landmark bonus
  const quality = QUALITY.filter(([re]) => re.test(text));
  s += quality.reduce((t, [, w]) => t + w, 0);
  const reasons = [...ai, ...bio, ...quality].map(([, , label]) => label).filter(Boolean);
  return { score: s, reasons: [...new Set(reasons)].slice(0, 6), ai: aiWeight, aiInTitle: hits(AI_TERMS, p.title).length > 0 };
}

/** A preprint revision whose first version is more than a month older than the pick date. */
export const isRevised = (p, date) => p.preprint && (p.version ?? 1) > 1 && !!p.firstPosted
  && (Date.parse(date) - Date.parse(p.firstPosted)) / 86400000 > 30;

/** Without a curator, only papers with a real AI angle may lead: an AI term in the title, or AI weight 3+. */
export const strongAI = (p) => p.aiInTitle || p.ai >= 3;

/**
 * Preference order for the day (indices into `shortlist`): the curator's pick and runner-ups, then
 * the rest. With no curator answer, papers with a strong AI angle go first.
 */
export function pickOrder(shortlist, curated) {
  const rest = curated ? [...shortlist.keys()] : [...shortlist.keys()].sort((a, b) => Number(strongAI(shortlist[b])) - Number(strongAI(shortlist[a])) || a - b);
  return [...new Set([...(curated ? [curated.pick, ...curated.runner_ups] : []), ...rest])].map((i) => shortlist[i]).filter(Boolean);
}

const str = (x) => typeof x === "string" && x.trim().length > 0;

/**
 * The six summary fields every summary has (the page and Listen read them); a summary missing any
 * is rejected. The newer fields (result, evidence, concepts, keyFigure) are optional, so summaries
 * written before them stay valid.
 */
export function validSummary(s) {
  return !!s && str(s.tldr) && str(s.background) && str(s.approach) && str(s.why) && str(s.limitations)
    && Array.isArray(s.findings) && s.findings.length > 0 && s.findings.every(str);
}

/** The evidence a summary reports, in the order the page shows it. */
export const EVIDENCE_FIELDS = ["data", "comparator", "validation", "metric", "implication", "limitation"];
// "Not reported", "N/A", "none": the paper didn't say, so the field is left out.
const said = (x) => str(x) && !/^(n\/?a|none|null|unknown|not (stated|reported|given|applicable|specified|mentioned|available)[^.]*)\.?$/i.test(x.trim());
const tidy = (x, max) => { const s = x.replace(/\s+/g, " ").trim(); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };

/**
 * A model's summary answer, reduced to what's kept: the six core fields, plus the optional ones
 * that are well-formed: `result` (the strongest result), `evidence` (data, comparator, validation,
 * metric, implication, limitation), `concepts` (up to 3 terms with definitions) and `keyFigure`
 * ({ label: "Figure 2", why }). Anything malformed is dropped, never invented. Null if the core is incomplete.
 */
export function normalizeSummary(out) {
  if (!validSummary(out)) return null;
  const s = { tldr: out.tldr.trim(), background: out.background.trim(), approach: out.approach.trim(), findings: out.findings.map((f) => f.trim()), why: out.why.trim(), limitations: out.limitations.trim() };
  if (said(out.result)) s.result = tidy(out.result, 400);
  if (out.evidence && typeof out.evidence === "object") {
    const ev = {};
    for (const k of EVIDENCE_FIELDS) if (said(out.evidence[k])) ev[k] = tidy(out.evidence[k], 400);
    if (Object.keys(ev).length) s.evidence = ev;
  }
  if (Array.isArray(out.concepts)) {
    const cs = out.concepts.filter((c) => said(c?.term) && said(c?.definition) && c.term.length <= 60)
      .slice(0, 3).map((c) => ({ term: tidy(c.term, 60), definition: tidy(c.definition, 320) }));
    if (cs.length) s.concepts = cs;
  }
  const label = String(out.keyFigure?.label ?? out.keyFigure ?? "").match(/\b(?:fig(?:ure)?\.?\s*)?(S?\d+)[A-Za-z]?\b/i);
  if (out.keyFigure && label && /fig/i.test(String(out.keyFigure?.label ?? out.keyFigure))) {
    s.keyFigure = { label: `Figure ${label[1].toUpperCase()}`, ...(said(out.keyFigure?.why) ? { why: tidy(out.keyFigure.why, 300) } : {}) };
  }
  return s;
}

/** Full text for the summary: references and back matter dropped before the length cut. */
export function trimForSummary(text, max = 60000) {
  const at = text.search(/\s(References|REFERENCES|Bibliography|Literature Cited)\s+(\[?1[\].]|\d+\.\s|[A-Z][a-z]+,? [A-Z]\.)/);
  const body = at > text.length * 0.5 ? text.slice(0, at) : text;
  return body.slice(0, max);
}
