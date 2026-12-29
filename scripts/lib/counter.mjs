// What a brief misses: for each key claim, a search of the public literature for work that
// contradicts or qualifies it, before anything is written. (A checker that sees only a brief's own
// sources can't notice what they leave out.) The checking model says what evidence against each
// claim would look like; Europe PMC and OpenAlex are searched for it (title, abstract, citations;
// both free and open); the model then judges each claim against the abstracts found, and the brief is
// corrected. Every verdict is kept in brief.counter. Abstracts are never stored.
import { getText, mapLimit } from "./papers.mjs";
import { verifyRef, addToCatalog, catalogTitle } from "./verify.mjs";

const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const untag = (s) => String(s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const doiOf = (d) => String(d ?? "").toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "") || null;

/** OpenAlex stores abstracts as word → positions. */
export function fromInverted(index) {
  if (!index) return "";
  const words = [];
  for (const [w, at] of Object.entries(index)) for (const i of at) words[i] = w;
  return words.join(" ");
}
const quoted = (t) => { const x = String(t).replace(/["\\():]/g, " ").trim(); return /[\s-]/.test(x) ? `"${x}"` : x; };

/** Papers for one query { terms (all in title or abstract), search (a phrase) }: [{ doi, title, year, cited, abstract }]. */
export async function searchPapers({ terms = [], search = "" }, per = 4) {
  const jobs = [];
  if (terms.length) jobs.push((async () => {
    const q = `TITLE_ABS:(${terms.slice(0, 4).map(quoted).join(" AND ")}) AND HAS_ABSTRACT:Y sort_cited:y`;
    const r = JSON.parse(await getText(`${EPMC}?${new URLSearchParams({ query: q, format: "json", resultType: "core", pageSize: per })}`, { tries: 2 }));
    return (r.resultList?.result ?? []).map((x) => ({ doi: doiOf(x.doi), title: untag(x.title), year: Number(x.pubYear), cited: x.citedByCount ?? 0, abstract: untag(x.abstractText) }));
  })());
  if (search) jobs.push((async () => {
    const r = JSON.parse(await getText(`https://api.openalex.org/works?${new URLSearchParams({ search: search.replace(/[^\p{L}\p{N}\s-]/gu, " "), filter: "has_abstract:true,is_retracted:false", "per-page": per, select: "doi,title,publication_year,cited_by_count,abstract_inverted_index" })}`, { tries: 2 }));
    return (r.results ?? []).map((x) => ({ doi: doiOf(x.doi), title: untag(x.title), year: x.publication_year, cited: x.cited_by_count, abstract: fromInverted(x.abstract_inverted_index) }));
  })());
  const done = await Promise.allSettled(jobs);
  if (jobs.length && done.every((d) => d.status === "rejected")) throw done[0].reason;
  return done.flatMap((d) => (d.status === "fulfilled" ? d.value : [])).filter((x) => x.doi && x.title && x.abstract.length > 200);
}

/** The claims of a brief, each with a stable label: K key points, M misconceptions, C cautions, A model angle, D derivation, F source facts. */
export function claimsOf(b) {
  const out = [];
  b.keyPoints.forEach((x, i) => out.push([`K${i}`, x]));
  b.misconceptions.forEach((x, i) => out.push([`M${i}`, `(a misconception the lesson corrects) ${x}`]));
  b.cautions.forEach((x, i) => out.push([`C${i}`, x]));
  for (const [k, v] of Object.entries(b.modelAngle ?? {})) out.push([`A:${k}`, typeof v === "string" ? v : JSON.stringify(v)]);
  if (b.derivation) out.push(["D", b.derivation]);
  b.packet.forEach((p) => p.facts.forEach((f, i) => out.push([`F:${p.source}:${i}`, `(said of the source ${p.source}) ${f}`])));
  return out;
}
/** Replaces a claim's text in the brief; false when the label doesn't exist. */
export function setClaim(b, id, text) {
  const [, kind, i] = id.match(/^([KMC])(\d+)$/) ?? [];
  const list = { K: b.keyPoints, M: b.misconceptions, C: b.cautions }[kind];
  if (list) { if (list[i] == null) return false; list[i] = text; return true; }
  if (id === "D" && b.derivation) { b.derivation = text; return true; }
  if (id.startsWith("A:") && Object.hasOwn(b.modelAngle ?? {}, id.slice(2))) { b.modelAngle[id.slice(2)] = text; return true; }
  const [f, source, n] = id.split(":");
  const facts = f === "F" ? b.packet.find((p) => p.source === source)?.facts : null;
  if (!facts || facts[n] == null) return false;
  facts[n] = text;
  return true;
}

const queriesPrompt = (b, claims) => `You are a sceptical scientist. A teaching brief for the lesson "${b.title}" makes the claims below. Some may be wrong, out of date, true only in some organism, cell type or condition, or stated too strongly. Plan a literature search that would expose that.

CLAIMS:
${claims.map(([id, x]) => `[${id}] ${x}`).join("\n")}

For every claim that a published finding could contradict or narrow (skip pure definitions and arithmetic), think what the opposing finding would be: the exception, the knockout without the expected effect, the failed replication, the condition where it reverses, the newer measurement. Then write one search for it.
Reply with JSON only:
{"queries": [{"claim": "<label>", "against": "<the finding that would undermine it, under 25 words>", "terms": ["<2 or 3 words or short names that would certainly appear in such a paper's title or abstract; single common words, gene or method names>"], "search": "<the opposing finding as a short plain phrase>"}, … at most 24, the claims the lesson leans on most first]}`;

const judgePrompt = (b, claims, found, evidence) => `You are a strict scientific referee checking a teaching brief for the lesson "${b.title}" before anyone writes from it. Below are its claims, what its own sources say, and abstracts found by searching for evidence against it.

CLAIMS:
${claims.map(([id, x]) => `[${id}] ${x}`).join("\n")}

THE BRIEF'S OWN SOURCES:
${evidence}

ABSTRACTS FOUND (many will be irrelevant; weigh the type of evidence, the organism and the date, and prefer direct tests over reviews):
${found.map((x, i) => `[R${i + 1}] ${x.title} (${x.year ?? "?"}; cited ${x.cited})\n${x.abstract.slice(0, 1600)}`).join("\n\n")}

Judge each claim: "supported", "qualified" (true only within limits the claim leaves out), "contradicted", "unsupported" (a statement about a source that the source's text doesn't back), or "open" (nothing here bears on it). Use your own knowledge to notice a problem, but only an abstract or a source above may justify a correction that states a finding; without one, make the claim more careful instead.
Reply with JSON only, listing only claims that must change:
{"claims": [{"claim": "<label>", "verdict": "qualified|contradicted|unsupported", "by": ["R3" or a source id, …], "why": "<under 40 words>", "text": "<the whole claim rewritten so that it is true, in the same style and about the same length; a misconception stays phrased as the misconception>"}],
 "add": [{"ref": "R3", "role": "landmark|review|frontier", "facts": ["<what this abstract establishes that the lesson should know, own words, with organism and conditions>"]}, … only abstracts that changed a claim or that the lesson would be wrong without; at most 5],
 "cautions": ["<a new caution for the writer, only if needed>"]}`;

/**
 * Searches for evidence against `b` and corrects it in place. `ask(label, prompt)` asks the checking
 * model for JSON; `evidence` is what the brief's sources say. Returns b.counter.
 */
export async function counterCheck(b, { ask, evidence, catalog }) {
  const claims = claimsOf(b);
  const plan = await ask("counter-evidence plan", queriesPrompt(b, claims));
  const queries = (plan.out.queries ?? []).filter((q) => q?.terms?.length || q?.search).slice(0, 24);
  if (!queries.length) throw new Error("the search for counter-evidence proposed no queries");
  const { results, failed, firstError } = await mapLimit(queries, 3, (q) => searchPapers(q), []);
  // A search that mostly failed is not a search that found nothing.
  if (failed > queries.length / 2) throw new Error(`the search for counter-evidence failed (${firstError})`);
  const own = new Set(b.packet.map((p) => doiOf(catalog.get(p.source)?.url)));
  const found = [...new Map(results.flat().filter((x) => !own.has(x.doi)).map((x) => [x.doi, x])).values()].slice(0, 80);
  const verdict = await ask("counter-evidence", judgePrompt(b, claims, found, evidence));
  const ref = (r) => found[Number(String(r).match(/^R(\d+)$/)?.[1]) - 1] ?? null;
  const changed = [];
  for (const c of verdict.out.claims ?? []) {
    if (!c?.text || !setClaim(b, String(c.claim), c.text)) continue;
    changed.push({ claim: c.claim, verdict: c.verdict, was: claims.find(([id]) => id === c.claim)?.[1] ?? null, now: c.text, why: c.why ?? null, by: (c.by ?? []).map((r) => ref(r)?.doi ?? r) });
  }
  const added = [];
  for (const a of (verdict.out.add ?? []).slice(0, 5)) {
    const x = ref(a.ref);
    const v = x && a.facts?.length ? await verifyRef({ ...(/^10\.48550\/arxiv\./.test(x.doi) ? { arxiv: x.doi.slice(15) } : { doi: x.doi }), title: x.title, year: x.year }) : null;
    if (!v) continue;
    const id = addToCatalog(catalog, v);
    if (b.packet.some((p) => p.source === id)) continue;
    b.packet.push({ source: id, role: ["landmark", "review", "frontier"].includes(a.role) ? a.role : "review", facts: a.facts.map(String) });
    added.push({ source: id, title: catalogTitle(v) });
  }
  b.cautions.push(...(verdict.out.cautions ?? []).filter((x) => typeof x === "string" && x).slice(0, 5));
  b.counter = { at: new Date().toISOString().slice(0, 10), model: verdict.model, claims: claims.length, queries: queries.length, failed, abstracts: found.length, changed, added };
  return b.counter;
}
