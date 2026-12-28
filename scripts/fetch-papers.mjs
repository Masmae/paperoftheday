// Picks the Paper of the Day.
//
//   node scripts/fetch-papers.mjs                    today's paper, plus up to 2 missed days from the last 45
//   node scripts/fetch-papers.mjs --date 2026-11-23  a given day, from papers that were out by then
//   node scripts/fetch-papers.mjs --dry-run          show the pick without saving
//   node scripts/fetch-papers.mjs --force            re-pick a day that already has a paper
//   node scripts/fetch-papers.mjs --backfill         add missing AI summaries to published days
//   node scripts/fetch-papers.mjs --enrich [10]      bring up to N older summaries up to date (evidence, concepts, key figure)
//   node scripts/fetch-papers.mjs --reindex          rebuild data/index.json and data/archive.json
//
// 1. Collects recent papers from bioRxiv/medRxiv (preprints), arXiv (ML + quantitative biology),
//    PubMed (top journals) and OpenAlex (highly cited classics) — free public APIs, no keys.
// 2. Scores them for "AI x transcriptomics / multiomics / biotech" relevance (scripts/lib/pick.mjs).
// 3. If GEMINI_API_KEY is set, a Gemini model reads the top candidates, picks
//    the most interesting one and writes "why it matters"; every paper shown gets an AI summary
//    from its open full text. Otherwise the best score wins.
//    The same request names the paper's strongest result, its evidence (data, comparator, validation,
//    metric, implication, limitation), concepts to explain and its key figure. Topic tags and the
//    lessons that explain a paper are computed without AI (js/topics.js). Older summaries are brought
//    up to date a few a day (ENRICH_PER_DAY), newest first.
// 4. Writes data/<date>.json, data/index.json, data/archive.json and data/status.json (what worked
//    and what didn't, shown in the app's Settings). Never repeats a paper.
// 5. Fails loudly: when the AI is set up but neither the curator nor any summary worked, it exits
//    non-zero after saving, so the Actions run turns red and GitHub sends an email.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, appendFileSync } from "node:fs";
import { getText, mapLimit, fullText, summarize, keyFigure, chat, parseJSON, checkAI, aiKey, AI_KEY_NAME, CURATOR_MODELS, redact } from "./lib/papers.mjs";
import { topicTags, matchLessons, paperText } from "../js/topics.js";
import { openLedger } from "./lib/ledger.mjs";
import {
  clean, venueName, parsePubmed, parseArxiv, parseBiorxiv, parseOpenAlex, score, keyOf, seenFrom, isSeen, addToPool, isRevised, pickOrder,
} from "./lib/pick.mjs";

const args = process.argv.slice(2);
const argVal = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const DRY = args.includes("--dry-run");
const ledger = DRY ? null : openLedger("daily");   // prices and guards every Gemini call (data/ledger/, shared with the lesson writer)
const FORCE = args.includes("--force");
const BACKFILL = args.includes("--backfill");
const REINDEX = args.includes("--reindex");
const ENRICH = args.includes("--enrich") ? Math.max(1, parseInt(argVal("--enrich"), 10) || 10) : 0;
const TODAY = new Date().toISOString().slice(0, 10);
const DATE_ARG = argVal("--date") || null;
if (DATE_ARG && (!/^\d{4}-\d{2}-\d{2}$/.test(DATE_ARG) || Number.isNaN(Date.parse(DATE_ARG)) || DATE_ARG > TODAY)) {
  console.error(`--date must be a day up to today, as YYYY-MM-DD (got "${DATE_ARG}")`);
  process.exit(2);
}
const DATA = new URL("../data/", import.meta.url);
mkdirSync(DATA, { recursive: true });

const STARTED = Date.now();
const BUDGET = 32 * 60 * 1000;          // no new work after this, so the job (45+ min) always gets to save
const timeLeft = () => BUDGET - (Date.now() - STARTED);
const GAP_DAYS = 45;                    // look this far back for days without a paper
const MAX_GAPS = 2;                     // missed days filled per run
const AUTO_BACKFILL = 8;                // failed summaries retried per daily run once the AI answers again
const ENRICH_PER_DAY = 10;              // older summaries brought up to date per day (one Flash-Lite request each)
const ENRICH_DAYS = 60;                 // …from days this recent

const shift = (date, n) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const readJSON = (url, fallback) => { try { return JSON.parse(readFileSync(url, "utf8")); } catch { return fallback; } };
const dayUrl = (date) => new URL(`${date}.json`, DATA);
const byDateDesc = (a, b) => b.date.localeCompare(a.date);
const annotate = (level, title, msg) => console.log(`::${level} title=${title}::${redact(String(msg)).replace(/\r?\n/g, " ")}`);
/** Every string in a value, redacted (what goes into the public status.json). */
const redactAll = (v) => (typeof v === "string" ? redact(v) : Array.isArray(v) ? v.map(redactAll) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactAll(x)])) : v);

// ---------------------------------------------------------------- sources (each returns { papers, error })

const BIORXIV_CATEGORIES = new Set([
  "bioinformatics", "genomics", "systems biology", "synthetic biology", "bioengineering",
  "biophysics", "molecular biology", "genetics", "cancer biology", "immunology", "cell biology",
]);

async function fromBiorxiv(date) {
  const papers = [], errors = [];
  for (const server of ["biorxiv", "medrxiv"]) {
    const base = `https://api.biorxiv.org/details/${server}/${shift(date, -7)}/${date}`;
    try {
      const first = JSON.parse(await getText(`${base}/0`));
      const total = Math.min(6000, parseInt(first.messages?.[0]?.total, 10) || 0);
      const cursors = [];
      for (let c = 30; c < total; c += 30) cursors.push(c);
      // The API returns 30 rows a page: fetch the other pages a few at a time.
      const pages = await mapLimit(cursors, 6, async (c) => JSON.parse(await getText(`${base}/${c}`)).collection ?? [], []);
      if (pages.failed) errors.push(`${server}: ${pages.failed} of ${cursors.length + 1} pages failed (${pages.firstError})`);
      papers.push(...parseBiorxiv([...(first.collection ?? []), ...pages.results.flat()], server, server === "biorxiv" ? BIORXIV_CATEGORIES : null));
    } catch (e) { errors.push(`${server}: ${e.message}`); }
  }
  return { papers, error: errors.join("; ") || null };
}

async function fromArxiv(date) {
  const queries = [
    "cat:q-bio.GN OR cat:q-bio.QM OR cat:q-bio.BM OR cat:q-bio.MN",
    '(cat:cs.LG OR cat:cs.AI OR cat:stat.ML) AND (abs:"single-cell" OR abs:transcriptom* OR abs:omics OR abs:protein OR abs:genomic OR abs:biolog*)',
  ];
  const from = shift(date, -10), range = `submittedDate:[${from.replaceAll("-", "")}0000 TO ${date.replaceAll("-", "")}2359]`;
  const papers = [], errors = [];
  for (const q of queries) {
    const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(`(${q}) AND ${range}`)}&sortBy=submittedDate&sortOrder=descending&max_results=300`;
    try { papers.push(...parseArxiv(await getText(url, { timeout: 60000 })).filter((p) => p.date >= from && p.date <= date)); }
    catch (e) { errors.push(e.message); }
    await new Promise((r) => setTimeout(r, 3500)); // arXiv asks for a pause between calls
  }
  return { papers, error: errors.join("; ") || null };
}

const TOP_JOURNALS = [
  "Nature", "Science", "Cell", "Nat Methods", "Nat Biotechnol", "Nat Genet", "Nat Mach Intell",
  "Nat Biomed Eng", "Nat Commun", "Cell Syst", "Cell Genom", "Genome Biol", "Genome Res",
  "Nucleic Acids Res", "Bioinformatics", "Mol Syst Biol", "Sci Adv", "Proc Natl Acad Sci U S A",
];

async function fromPubmed(date) {
  const ai = '("deep learning"[tiab] OR "machine learning"[tiab] OR "foundation model"[tiab] OR "language model"[tiab] OR transformer[tiab] OR "neural network"[tiab] OR "artificial intelligence"[tiab] OR generative[tiab])';
  const bio = '(transcriptom*[tiab] OR "single-cell"[tiab] OR "single cell"[tiab] OR multiomic*[tiab] OR multi-omic*[tiab] OR "spatial"[tiab] OR proteom*[tiab] OR "protein structure"[tiab] OR "protein design"[tiab] OR genom*[tiab] OR "gene expression"[tiab])';
  const journals = "(" + TOP_JOURNALS.map((j) => `"${j}"[ta]`).join(" OR ") + ")";
  const base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
  try {
    const s = JSON.parse(await getText(`${base}/esearch.fcgi?db=pubmed&retmode=json&retmax=250&datetype=edat&mindate=${shift(date, -30).replaceAll("-", "/")}&maxdate=${date.replaceAll("-", "/")}&term=${encodeURIComponent(`${ai} AND ${bio} AND ${journals}`)}`));
    const ids = s.esearchresult?.idlist ?? [];
    if (!ids.length) return { papers: [], error: null };
    await new Promise((r) => setTimeout(r, 400));
    return { papers: parsePubmed(await getText(`${base}/efetch.fcgi?db=pubmed&retmode=xml&id=${ids.join(",")}`, { timeout: 60000 }), date), error: null };
  } catch (e) { return { papers: [], error: e.message }; }
}

// Classics: highly cited AI x omics papers from recent years (OpenAlex, free, no key).
// They compete with new papers so a landmark can still be the Paper of the Day.
const CLASSIC_QUERIES = [
  '"single-cell" AND ("foundation model" OR transformer OR "deep learning" OR "neural network")',
  '"spatial transcriptomics" AND ("deep learning" OR "graph neural" OR transformer OR "foundation model")',
  '(multiomics OR "multi-omics" OR "multi-omic") AND ("deep learning" OR "foundation model" OR "variational autoencoder")',
  '("protein structure" OR "protein design" OR "protein language model") AND ("deep learning" OR transformer OR diffusion)',
  '("gene expression" OR "gene regulatory" OR genomics) AND (transformer OR "foundation model" OR "language model")',
  '"single-cell" AND perturbation AND ("deep learning" OR generative OR "foundation model")',
];

async function fromOpenAlex(date) {
  const papers = [], errors = [];
  for (const q of CLASSIC_QUERIES) {
    const url = "https://api.openalex.org/works?" + new URLSearchParams({
      filter: `title_and_abstract.search:${q},from_publication_date:2016-01-01,to_publication_date:${shift(date, -60)},cited_by_count:>80,has_abstract:true,type:article`,
      sort: "cited_by_count:desc", "per-page": "40",
    });
    try { papers.push(...parseOpenAlex(JSON.parse(await getText(url)).results)); } catch (e) { errors.push(e.message); }
    await new Promise((r) => setTimeout(r, 300));
  }
  return { papers, error: errors.length ? `${errors.length} of ${CLASSIC_QUERIES.length} queries failed (${errors[0]})` : null };
}

// ---------------------------------------------------------------- AI curator
//
// With a GEMINI_API_KEY secret, a Gemini model reads the shortlist, picks the most interesting
// paper and writes "why it matters". One request a day. Returns { ok: true, pick, runner_ups, why,
// tldr, model } or { ok: false, error }.

async function curate(candidates) {
  const list = candidates.map((p, i) => `[${i}] ${p.title}\nVenue: ${p.venue}${p.preprint ? ` (preprint${p.revised ? `; revised v${p.version}, first posted ${p.firstPosted}` : ""})` : ""}${p.classic ? ` (${p.year}, ${p.citations} citations)` : ""}\nAbstract: ${p.abstract.slice(0, 2200)}`).join("\n\n");
  const system = `You curate a daily "Paper of the Day" for a researcher who applies AI to transcriptomics and multiomics. They also love general AI advances with clear biological applications and landmark biotech (AlphaFold-level).
Score each candidate privately on five criteria, 1-5 each:
1. Novelty: a genuinely new capability, idea or result (not an incremental tweak).
2. Generality: works across datasets, tissues, species or tasks; reusable by others.
3. Rigor: large-scale data, independent or experimental validation, strong baselines.
4. Relevance: AI for transcriptomics / single-cell / spatial / multiomics, protein or genome modeling, or a broadly useful AI method for biology.
5. Impact: would change how people in the field work, or is simply surprising and delightful.
Reject: reviews, perspectives, narrow clinical prediction models, gene-signature or hub-gene studies, databases or web servers without a new method, and hype without evidence. Prefer new work over revisions of old preprints.
Pick the paper with the best total (ties: prefer novelty and generality). Answer with JSON only.`;
  const user = `Today's candidates:\n\n${list}\n\nReply with JSON only, no other text:\n{"pick": <index>, "why": "<2-3 plain-language sentences on why it matters>", "tldr": "<one sentence: what they did and found>", "runner_ups": [<3 indices>]}`;
  const errors = [];
  for (const model of CURATOR_MODELS) {
    try {
      const { text, usage } = await chat(model, [{ role: "system", content: system }, { role: "user", content: user }], { effort: "medium" });
      const out = parseJSON(text);
      if (!Number.isInteger(out.pick) || !candidates[out.pick]) throw new Error("the answer had no valid pick");
      out.runner_ups = (out.runner_ups ?? []).filter((i) => Number.isInteger(i) && candidates[i] && i !== out.pick);
      console.log(`curator: ${model} (${usage?.total_tokens ?? "?"} tokens)`);
      return { ok: true, pick: out.pick, runner_ups: out.runner_ups, why: out.why || null, tldr: out.tldr || null, model };
    } catch (e) { errors.push(`${model}: ${e.message}`); console.warn(`curator ${model}: ${e.message}`); }
  }
  return { ok: false, error: errors.join("; ") };
}

// ---------------------------------------------------------------- the day records

// The syllabus, for the lessons that explain each paper.
const curriculum = readJSON(new URL("../learn/curriculum.json", import.meta.url), { tracks: [] });
/** Topic tags (vocabulary ids) and the lessons that explain a paper, computed without AI. */
const topicsOf = (p) => ({ tags: topicTags(p).map((t) => t.id), lessons: matchLessons(paperText(p), curriculum).map((l) => l.id) });

const records = new Map();
for (const f of readdirSync(DATA)) {
  const m = f.match(/^(\d{4}-\d{2}-\d{2})\.json$/);
  if (m) { const rec = readJSON(dayUrl(m[1]), null); if (rec?.paper) records.set(m[1], rec); }
}
let seen = seenFrom(records.values());
const indexUrl = new URL("index.json", DATA), archiveUrl = new URL("archive.json", DATA), statusUrl = new URL("status.json", DATA);

/** index.json (the days, for Today and paging) and archive.json (every paper shown, for the Archive's search), rebuilt from the day files. */
function writeIndex() {
  const days = [...records.values()].sort(byDateDesc);
  writeFileSync(indexUrl, JSON.stringify({
    days: days.map((r) => ({ date: r.date, title: r.paper.title, venue: venueName(r.paper.venue), key: keyOf(r.paper), also: (r.also ?? []).map(keyOf), ...(r.paper.classic ? { classic: true } : {}) })),
  }, null, 1));
  writeFileSync(archiveUrl, JSON.stringify({
    updated: TODAY,
    papers: days.flatMap((r) => [r.paper, ...(r.also ?? [])].map((p, i) => ({
      date: r.date, ...(i ? { also: i - 1 } : {}), title: p.title, venue: venueName(p.venue),
      ...(p.summary ? { summary: true } : {}), ...(p.classic ? { classic: true } : {}), ...(p.preprint ? { preprint: true } : {}), topics: p.reasons ?? [],
      tags: p.tags ?? topicsOf(p).tags, authors: p.authors ?? [], ...(p.doi ? { doi: p.doi } : {}), ...(p.figure ? { figure: true } : {}),
    }))),
  }));
}

const slim = (p) => ({
  title: p.title, authors: p.authors, authorCount: p.authors.length, venue: venueName(p.venue), preprint: !!p.preprint,
  date: p.date, doi: p.doi, url: p.url, abstract: p.abstract, reasons: p.reasons, score: Math.round(p.score * 10) / 10,
  ...((p.version ?? 1) > 1 && p.firstPosted ? { version: p.version, firstPosted: p.firstPosted } : {}),
  ...(p.publishedDoi ? { publishedDoi: p.publishedDoi } : {}),
  ...(p.classic ? { classic: true, citations: p.citations, year: p.year } : {}),
});
/** A paper as stored: its summary (or why it has none), its key figure, topic tags and matching lessons. */
function withSummary(p, r) {
  const out = { ...slim(p), summary: r?.summary ?? null, ...(r && r.status !== "ok" ? { summaryStatus: r.status } : {}), ...(r?.figure ? { figure: r.figure } : {}) };
  return { ...out, ...topicsOf(out) };
}

// ---------------------------------------------------------------- summaries

let ai = { ok: false, state: "unchecked" };
let aiFailures = 0;                       // summary calls that failed in a row because of the AI itself
const aiDown = () => !ai.ok || aiFailures >= 3;

/**
 * Full text, then the AI summary and key figure. While the AI is unavailable this still tells "no
 * free full text" from "AI failed", and still finds the key figure (without the summary's choice).
 */
async function summaryFor(p) {
  if (timeLeft() < 4 * 60 * 1000) return { status: "failed", error: "out of time in this run" };
  const ft = await fullText(p);
  if (!ft) return { status: "nofulltext" };
  if (aiDown()) return { status: ai.state === "nokey" ? "nokey" : "failed", error: ai.error ?? "the AI didn't answer earlier in this run", figure: keyFigure(p, ft) };
  const r = await summarize(p, ft);
  aiFailures = r.status === "failed" ? aiFailures + 1 : 0;
  return r.status === "failed" ? { ...r, figure: keyFigure(p, ft) } : r;
}

/** Stores a fresh summary result on a published paper (and refreshes its tags and lessons). */
function applySummary(p, r, isPick) {
  if (r.status === "ok") {
    p.summary = r.summary; delete p.summaryStatus;
    if (isPick) { p.tldr ||= r.summary.tldr; p.why ||= r.summary.why; }
  } else if (!p.summary) p.summaryStatus = r.status;
  if (r.figure) { p.figure = r.figure; delete p.figureChecked; }
  Object.assign(p, topicsOf(p));
}
// The manual backfill retries every paper without a summary (open full text can appear later) and
// redoes summaries made from the abstract, or from bioRxiv XML before the full-text checks existed.
const needsSummary = (p) => !p.summary || p.summary.source === "abstract only" || (p.summary.source?.startsWith("bioRxiv") && !p.summary.chars);

/** Adds missing summaries to published days, newest first. `which` picks the papers to retry. */
async function backfill(limit, which) {
  const out = { tried: 0, ok: 0, failed: 0, nofulltext: 0 };
  if (aiDown()) return out;
  for (const rec of [...records.values()].sort(byDateDesc)) {
    let changed = false;
    for (const p of [rec.paper, ...(rec.also ?? [])]) {
      if (out.tried >= limit || timeLeft() < 4 * 60 * 1000 || aiDown()) break;
      if (!which(p)) continue;
      out.tried++;
      const r = await summaryFor(p);
      out[r.status === "ok" ? "ok" : r.status === "nofulltext" ? "nofulltext" : "failed"]++;
      if (r.status === "ok") console.log(`${rec.date}: summarized — ${p.title}`);
      else if (r.status === p.summaryStatus && !r.figure) continue;
      applySummary(p, r, p === rec.paper);
      changed = true;
    }
    if (changed && !DRY) writeFileSync(dayUrl(rec.date), JSON.stringify(rec, null, 1));
  }
  return out;
}

// Summaries written before the evidence fields (summary.v < 2) are redone with the current request,
// newest first; papers from structured full text that have no key figure yet get one (no AI needed).
// Bounded per day (status.json → enrich) and resumable: each paper is updated in its day file as
// soon as it's done, so an interrupted run loses nothing and the next one continues.
const needsEnrich = (p) => (p.summary && (p.summary.v ?? 1) < 2) || (!p.figure && !p.figureChecked && p.summaryStatus !== "nofulltext");

async function enrich(limit) {
  const out = { tried: 0, ok: 0, figures: 0, failed: 0 };
  const since = shift(TODAY, -ENRICH_DAYS);
  for (const rec of [...records.values()].filter((r) => r.date >= since).sort(byDateDesc)) {
    let changed = false;
    for (const p of [rec.paper, ...(rec.also ?? [])]) {
      if (out.tried >= limit || timeLeft() < 4 * 60 * 1000) break;
      if (!needsEnrich(p)) continue;
      // While the AI is down, an old summary stays as it is, but the paper can still get its figure.
      const redo = p.summary && (p.summary.v ?? 1) < 2 && !aiDown();
      if (!redo && (p.figure || p.figureChecked)) continue;
      out.tried++;
      const ft = await fullText(p);
      if (!ft) { p.figureChecked = TODAY; changed = true; continue; }
      let r = { status: "nofulltext" };
      if (redo) {
        r = await summarize(p, ft);
        aiFailures = r.status === "failed" ? aiFailures + 1 : 0;
        if (r.status === "failed") out.failed++;
      }
      if (r.status === "ok") { out.ok++; p.summary = r.summary; }
      const fig = r.figure ?? keyFigure(p, ft, null);
      if (fig) { p.figure = fig; delete p.figureChecked; out.figures++; } else p.figureChecked = TODAY;
      Object.assign(p, topicsOf(p));
      console.log(`${rec.date}: enriched — ${p.title.slice(0, 70)}${r.status === "ok" ? " (summary)" : ""}${fig ? ` (${fig.label}${fig.embed ? "" : ", link only"})` : ""}`);
      changed = true;
    }
    if (changed && !DRY) writeFileSync(dayUrl(rec.date), JSON.stringify(rec, null, 1));
    if (out.tried >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------- one day's pick

async function pickDay(DATE) {
  const isToday = DATE === TODAY;
  const [bx, ax, pm, oa] = await Promise.all([fromBiorxiv(DATE), fromArxiv(DATE), fromPubmed(DATE), fromOpenAlex(DATE)]);
  const sources = Object.fromEntries([["bioRxiv/medRxiv", bx], ["arXiv", ax], ["PubMed", pm], ["classics", oa]]
    .map(([name, r]) => [name, { count: r.papers.length, ...(r.error ? { error: r.error } : {}) }]));
  console.log(`${DATE} fetched: ${Object.entries(sources).map(([n, s]) => `${n} ${s.count}${s.error ? ` (${s.error})` : ""}`).join(", ")}`);

  // Rolling pool: the best unpicked papers seen over the last 3 weeks, so the pick doesn't have to
  // come from today's batch. A past day only sees papers that were out by then.
  const poolUrl = new URL("pool.json", DATA);
  const byKey = new Map();
  addToPool(byKey, (readJSON(poolUrl, {}).papers ?? []).filter((p) => (p.firstSeen ?? DATE) <= DATE)
    .map((p) => ({ ...p, title: clean(p.title).replace(/(?<!\b[A-Z]|al)\.$/, ""), abstract: clean(p.abstract), venue: venueName(p.venue) })));
  addToPool(byKey, [...pm.papers, ...bx.papers, ...ax.papers, ...oa.papers], { firstSeen: DATE });
  const ageDays = (p) => Math.max(0, (Date.parse(DATE) - Date.parse(p.firstSeen ?? DATE)) / 86400000);

  // Variety: don't serve the same kind of paper three days running; at most one classic every few days.
  const before = [...records.values()].filter((r) => r.date < DATE).sort(byDateDesc).slice(0, 3);
  const recent = before.map((r) => r.paper.reasons ?? []);
  const tooSimilar = (p) => recent.filter((r) => p.reasons.filter((x) => r.includes(x)).length >= 3).length;
  const recentClassic = before.some((r) => r.paper.classic);

  const ranked = [...byKey.values()]
    .filter((p) => !isSeen(p, seen) && !p.nonResearch && ageDays(p) <= 21)
    .map((p) => ({ ...p, ...score(p), revised: isRevised(p, DATE) }))
    .map((p) => ({ ...p, rank: p.score - (p.classic ? 0 : 0.15 * ageDays(p)) - 2 * tooSimilar(p) - (p.classic && recentClassic ? 8 : 0) - (p.revised ? 4 : 0) }))
    .filter((p) => p.score > 8)
    .sort((a, b) => b.rank - a.rank);
  if (!ranked.length) throw new Error("no suitable papers found");
  console.log(`pool: ${byKey.size} papers, ${ranked.length} good candidates`);

  const shortlist = ranked.slice(0, 30);
  const curated = DRY ? { ok: false, error: "dry run" } : ai.ok ? await curate(shortlist) : { ok: false, error: ai.error };
  const order = pickOrder(shortlist, curated.ok ? curated : null);

  // The pick and the runner-ups should have an AI summary, which needs open full text, so walk down
  // the preference order (a few tries each). While the AI is down, prefer papers with free full text,
  // so their summaries can be added later.
  const results = new Map();
  const tryOne = async (p) => { if (!results.has(p)) results.set(p, await summaryFor(p)); return results.get(p); };
  const usable = (r) => r.status === "ok" || (aiDown() && r.status !== "nofulltext");
  let pick = order[0];
  if (!DRY) {
    for (const p of order.slice(0, 6)) if (usable(await tryOne(p))) { pick = p; break; }
  }
  const pickRes = results.get(pick) ?? null;
  const rest = order.filter((p) => p !== pick);
  const also = [];
  if (!DRY) {
    for (const p of rest.slice(0, 8)) { if (also.length === 3) break; if (usable(await tryOne(p))) also.push(p); }
  }
  for (const p of rest) { if (also.length >= 3) break; if (!also.includes(p)) also.push(p); }

  const lead = pick === order[0] && curated.ok;
  const rec = {
    date: DATE,
    pickedBy: curated.ok ? curated.model : "score",
    paper: { ...withSummary(pick, pickRes), tldr: (lead && curated.tldr) || pickRes?.summary?.tldr || null, why: (lead && curated.why) || pickRes?.summary?.why || null },
    also: also.map((p) => withSummary(p, results.get(p))),
    candidates: ranked.length,
    ...(isToday ? {} : { filledOn: TODAY }),
  };
  console.log(`\n${DATE} — ${rec.pickedBy}: ${pick.title} (${pick.venue}, score ${pick.score})`);
  for (const a of also) console.log(`   also: ${a.title} (${a.venue})`);
  if (DRY) return { rec, curated, sources, counts: {} };

  writeFileSync(dayUrl(DATE), JSON.stringify(rec, null, 1));
  records.set(DATE, rec);
  seen = seenFrom(records.values());
  if (isToday) {
    const keep = ranked.filter((p) => !isSeen(p, seen)).slice(0, 250)
      .map(({ rank: _r, score: _s, reasons: _re, ai: _a, aiInTitle: _t, revised: _v, types: _ty, ...p }) => ({ ...p, abstract: p.abstract.slice(0, 3000) }));
    writeFileSync(poolUrl, JSON.stringify({ updated: DATE, papers: keep }));
  }
  const counts = { ok: 0, nofulltext: 0, failed: 0, nokey: 0, unchecked: 0 };
  for (const p of [rec.paper, ...rec.also]) counts[p.summary ? "ok" : p.summaryStatus ?? "unchecked"]++;
  return { rec, curated, sources, counts };
}

// ---------------------------------------------------------------- main

if (REINDEX) { writeIndex(); console.log(`index: ${records.size} days`); process.exit(0); }

const status = readJSON(statusUrl, {});
const report = [];                       // lines for the GitHub run summary
const picks = [], pickErrors = [];
ai = DRY ? { ok: false, state: "dry run" } : await checkAI();
console.log(`AI: ${ai.state}${ai.error ? ` — ${ai.error}` : ""}`);

let backfilled = null, enriched = null;
if (ENRICH) {
  enriched = DRY ? null : await enrich(ENRICH);
  if (enriched) console.log(`enrich: ${enriched.ok} summaries and ${enriched.figures} figures from ${enriched.tried} papers`);
} else if (BACKFILL) {
  backfilled = await backfill(Infinity, needsSummary);
  console.log(`backfill: ${backfilled.ok} of ${backfilled.tried} summarized, ${backfilled.nofulltext} without free full text, ${backfilled.failed} failed`);
} else {
  // Today first, then the most recent days the schedule missed (GitHub sometimes starts a run hours
  // late or skips it), each picked only from papers that were out on that day.
  const missed = [];
  const first = [...records.keys()].sort()[0];
  for (let d = shift(TODAY, -1); first && d > first && d >= shift(TODAY, -GAP_DAYS); d = shift(d, -1)) if (!records.has(d)) missed.push(d);
  const targets = DATE_ARG ? [DATE_ARG] : [TODAY, ...missed.slice(0, MAX_GAPS)];
  for (const date of targets) {
    if (records.has(date) && !FORCE && !DRY) { console.log(`${date} already has a paper; keeping it (use --force to re-pick).`); continue; }
    if (picks.length && timeLeft() < 15 * 60 * 1000) { console.log(`no time left for ${date}; the next run picks it.`); break; }
    try { picks.push(await pickDay(date)); } catch (e) { pickErrors.push(`${date}: ${e.message}`); console.error(`${date}: ${e.message}`); }
    if (DRY) break;
  }
  // Once the AI answers again, add the summaries it couldn't write, a few each day.
  if (!DRY && !aiDown() && timeLeft() > 6 * 60 * 1000) {
    backfilled = await backfill(AUTO_BACKFILL, (p) => !p.summary && p.summaryStatus === "failed");
    if (backfilled.tried) console.log(`backfill: ${backfilled.ok} of ${backfilled.tried} missing summaries added`);
  }
  // Then a few older papers get the newer summary fields and a key figure, within the day's allowance.
  const usedToday = status.enrich?.date === TODAY ? status.enrich.tried ?? 0 : 0;
  if (!DRY && !aiDown() && timeLeft() > 6 * 60 * 1000 && usedToday < ENRICH_PER_DAY) {
    enriched = await enrich(ENRICH_PER_DAY - usedToday);
    if (enriched.tried) console.log(`enrich: ${enriched.ok} summaries and ${enriched.figures} figures brought up to date`);
  }
}
if (DRY) process.exit(pickErrors.length ? 1 : 0);

// ---- save, report, and fail loudly when the AI didn't work

writeIndex();
const days = [...records.values()].sort(byDateDesc);
const lastCurated = days.find((r) => r.pickedBy && r.pickedBy !== "score")?.date ?? null;
const latest = picks.at(0);
const curatorOk = picks.some((r) => r.curated.ok);
const summariesOk = picks.reduce((n, r) => n + r.counts.ok, 0) + (backfilled?.ok ?? 0);
const missing = days.flatMap((r) => [r.paper, ...(r.also ?? [])]).filter((p) => !p.summary && p.summaryStatus === "failed").length;
// A catch-up run that found nothing to do (and no change in the AI's state) leaves the report as it was.
const changed = picks.length || pickErrors.length || backfilled?.tried || enriched?.tried || BACKFILL || ENRICH || status.ai?.state !== ai.state || status.ai?.error !== ai.error;
status.updated = new Date().toISOString();
status.run = {
  at: status.updated, seconds: Math.round((Date.now() - STARTED) / 1000), mode: ENRICH ? "enrich" : BACKFILL ? "backfill" : DATE_ARG ? "date" : "daily",
  picked: picks.map((r) => r.rec.date), ...(pickErrors.length ? { error: pickErrors.join("; ") } : {}),
};
status.ai = { configured: !!aiKey(), provider: "Gemini", state: ai.state, ...(ai.error ? { error: ai.error } : {}) };
const spend = ledger.spent();
status.spend = { month: spend.month, usd: +spend.usd.toFixed(2), budget: spend.budget, paper: +spend.paper.toFixed(2), lessons: +spend.lessons.toFixed(2), at: status.updated };
if (latest) {
  status.curator = {
    date: latest.rec.date, ok: latest.curated.ok, ...(latest.curated.ok ? { model: latest.curated.model } : { error: latest.curated.error }),
    lastOk: lastCurated, downSince: lastCurated ? days.filter((r) => r.date > lastCurated).at(-1)?.date ?? null : days.at(-1)?.date ?? null,
  };
  status.summaries = { date: latest.rec.date, ...latest.counts };
  status.sources = { date: latest.rec.date, ...latest.sources };
}
status.summariesMissing = missing;
if (backfilled?.tried) status.backfill = { at: status.updated, ...backfilled };
if (enriched?.tried) status.enrich = { date: TODAY, ...enriched, tried: enriched.tried + (status.enrich?.date === TODAY ? status.enrich.tried ?? 0 : 0) };
if (changed) writeFileSync(statusUrl, JSON.stringify(redactAll(status), null, 1) + "\n");

const fmt = (r) => `**${r.rec.date}:** ${r.rec.paper.title} (${r.rec.paper.venue}) — picked by ${r.curated.ok ? `the AI curator (${r.curated.model})` : "relevance score"} from ${r.rec.candidates} candidates; AI summaries ${r.counts.ok} of ${r.rec.also.length + 1}`;
report.push(`### Paper of the Day`, ...picks.map(fmt), ...pickErrors.map((e) => `**Couldn't pick** ${e}`));
if (!picks.length && !pickErrors.length && !BACKFILL) report.push(`Today (${TODAY}) already had its paper.`);
report.push(`**AI (Gemini):** ${ai.state}${ai.error ? ` — ${ai.error}` : ""}`);
if (latest && !latest.curated.ok) report.push(`**Curator:** ${latest.curated.error}${lastCurated ? ` (last AI pick: ${lastCurated})` : ""}`);
if (latest) report.push(`**Sources:** ${Object.entries(latest.sources).map(([n, s]) => `${n} ${s.count}${s.error ? ` ⚠ ${s.error}` : ""}`).join(" · ")}`);
if (backfilled?.tried) report.push(`**Backfill:** ${backfilled.ok} of ${backfilled.tried} summaries added`);
if (enriched?.tried) report.push(`**Brought up to date:** ${enriched.ok} summaries and ${enriched.figures} key figures (${enriched.tried} papers)`);
if (missing) report.push(`**Summaries still missing:** ${missing}`);
report.push(`**${ledger.report()}**`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, redact(report.join("\n\n")) + "\n");
if (process.env.GITHUB_OUTPUT) {
  const message = ENRICH ? `Bring summaries up to date: ${enriched?.ok ?? 0} summaries, ${enriched?.figures ?? 0} figures`
    : BACKFILL ? `Backfill AI summaries: ${backfilled?.ok ?? 0} added`
    : picks.length ? `Paper of the Day: ${picks.map((r) => r.rec.date).join(", ")}` : `Daily run: ${TODAY}`;
  appendFileSync(process.env.GITHUB_OUTPUT, `message=${message}\n`);
}
console.log("saved.");

let failed = false;
for (const e of pickErrors) { annotate("error", "No paper", e); failed = true; }
if (BACKFILL && aiDown()) { annotate("error", "Backfill", `The AI isn't available: ${ai.error ?? "it stopped answering"}`); failed = true; }
const aiTried = ENRICH ? false : BACKFILL ? (backfilled?.tried ?? 0) > 0 : picks.length > 0;
if (status.ai.configured && aiTried && !curatorOk && summariesOk === 0) {
  annotate("error", "AI curator and summaries", `Nothing from the AI worked: ${latest?.curated.error ?? ai.error ?? "every summary failed"}`);
  failed = true;
} else if (!status.ai.configured && picks.length) {
  annotate("warning", "AI curator off", `No ${AI_KEY_NAME} secret: picked by relevance score, no AI summaries.`);
}
process.exit(failed ? 1 : 0);
