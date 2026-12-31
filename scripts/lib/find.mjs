// Finds what a lesson is written from: a few reliable, openly licensed reviews, surveys, tutorials or
// lecture notes. Biology from Europe PMC (review articles first); general AI from arXiv, with the
// classic papers and surveys looked up by title; AI applied to biology from both (arXiv through
// OpenAlex, which allows about 100 searches a day). Works under CC BY or CC0, whose full text a model
// may be given (lib/evidence.mjs); general AI may also rest on abstracts. A small model names the
// searches and picks from the results; what the first picks leave uncovered is searched for once
// more. It can't add a work no search returned.
import { mkdirSync, rmdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getText } from "./papers.mjs";
import { mayUseFullText, untag } from "./evidence.mjs";

const PER_SEARCH = 12;
const PATIENT = { tries: 6, pause: 8000 };     // a search service that is down or busy gets two minutes to recover
const plain = (q) => String(q ?? "").replace(/[^\p{L}\p{N} -]/gu, " ").split(/\s+/).filter((w) => w.length > 1).slice(0, 7);

async function europePMC(q, reviewsOnly) {
  const words = plain(q);
  if (!words.length) return [];
  const query = `TITLE_ABS:(${words.map((w) => `"${w}"`).join(" AND ")})${reviewsOnly ? ' AND PUB_TYPE:"review"' : ""} AND LICENSE:"CC BY" AND OPEN_ACCESS:y AND IN_EPMC:y`;
  const r = JSON.parse(await getText(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&sort=${encodeURIComponent("CITED desc")}&format=json&resultType=core&pageSize=${PER_SEARCH}`, PATIENT));     // the default order is newest first
  return (r.resultList?.result ?? []).filter((x) => x.doi && x.pmcid && mayUseFullText(x.license)).map((x) => ({
    url: `https://doi.org/${x.doi.toLowerCase()}`, title: untag(x.title ?? "").replace(/\.$/, ""), year: Number(x.pubYear) || null, cited: x.citedByCount ?? 0,
    firstAuthor: x.authorList?.author?.[0]?.lastName ?? null, authors: x.authorList?.author?.length ?? 1, venue: x.journalInfo?.journal?.title ?? "", abstract: untag(x.abstractText ?? "") }));
}

/** The text of OpenAlex's inverted index of an abstract. */
export const fromInverted = (index) => Object.entries(index ?? {}).flatMap(([w, at]) => at.map((i) => [i, w])).sort((a, b) => a[0] - b[0]).map(([, w]) => w).join(" ");

const plainTitle = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** The works in an answer of arXiv's search API. */
export const arxivEntries = (xml) => [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
  const one = (tag) => untag(e.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? "").replace(/\s+/g, " ").trim();
  const id = one("id").match(/arxiv\.org\/abs\/([\w./-]+?)(v\d+)?$/)?.[1], authors = [...e.matchAll(/<name>([^<]+)<\/name>/g)].map((m) => m[1].trim());
  return id ? { url: `https://arxiv.org/abs/${id}`, title: one("title"), year: Number(one("published").slice(0, 4)) || null, firstAuthor: authors[0]?.split(" ").at(-1) ?? null, authors: authors.length, venue: `arXiv:${id}`, abstract: one("summary") } : null;
}).filter(Boolean);
const LOCK = join(tmpdir(), "potd-arxiv.lock"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** arXiv asks for one request every 3 seconds in all: lessons written at once, each in its own process, take turns. */
async function inTurn(run) {
  for (;;) {
    try { mkdirSync(LOCK); break; } catch { /* another lesson's turn */ }
    try { if (Date.now() - statSync(LOCK).mtimeMs > 5 * 60_000) rmdirSync(LOCK); } catch { /* just released */ }     // left by a run that was stopped
    await wait(500);
  }
  try { return await run(); } finally { await wait(3500); try { rmdirSync(LOCK); } catch { /* already gone */ } }
}
/** General AI: the named works that arXiv has under exactly that title (one request for all), then what the searches find. */
async function fromArxivSearch(titles, queries) {
  const ask = (query, n) => inTurn(async () => arxivEntries(await getText(`https://export.arxiv.org/api/query?search_query=${encodeURIComponent(query)}&sortBy=relevance&max_results=${n}`, { tries: 4, pause: 15_000 })));
  const wanted = new Set(titles.map(plainTitle).filter(Boolean)), lists = [], errors = [];
  const requests = [
    ...(wanted.size ? [async () => (await ask([...wanted].map((t) => `ti:"${t}"`).join(" OR "), 40)).filter((x) => wanted.delete(plainTitle(x.title))).map((x) => ({ ...x, named: true }))] : []),
    ...queries.map((q) => () => ask(plain(q).map((w) => `abs:${w}`).join(" AND "), PER_SEARCH)),
  ];
  for (const r of requests) try { lists.push(await r()); } catch (e) { errors.push(e); }
  if (!lists.length) throw errors[0] ?? new Error("none were proposed");
  return lists;
}

async function arxivWorks(q) {
  const words = plain(q);
  if (!words.length) return [];
  const r = JSON.parse(await getText(`https://api.openalex.org/works?search=${encodeURIComponent(words.join(" "))}&filter=locations.source.id:s4306400194,best_oa_location.license:cc-by&per_page=${PER_SEARCH}&select=title,publication_year,cited_by_count,authorships,locations,abstract_inverted_index`, PATIENT));
  return (r.results ?? []).flatMap((x) => {
    const id = (x.locations ?? []).map((l) => l.landing_page_url?.match(/arxiv\.org\/abs\/([\w./-]+?)(v\d+)?$/)?.[1]).find(Boolean);
    if (!id || !x.title) return [];
    return [{ url: `https://arxiv.org/abs/${id}`, title: untag(x.title), year: x.publication_year, cited: x.cited_by_count ?? 0,
      firstAuthor: x.authorships?.[0]?.author?.display_name?.split(" ").at(-1) ?? null, authors: x.authorships?.length ?? 1, venue: `arXiv:${id}`, abstract: fromInverted(x.abstract_inverted_index) }];
  });
}

const planPrompt = (topic, track, gaps) => `${topic}

To write this lesson we need 3–4 open ${track === "bio" ? "review articles" : "surveys, tutorials, lecture notes or clear foundational papers"} that together cover its focus.${gaps ? ` The works found so far leave this uncovered: ${gaps}\nSearch only for that.` : ""} Give ${gaps ? 6 : 5} different searches of titles and abstracts, each 2–4 plain keywords that such a work would certainly contain (every word must match, so fewer is better; no operators). Start with the broadest standard name of the topic; let the others cover its separate parts.${track === "general" ? `
Also give the exact titles of up to 6 works on arXiv: the papers that introduced the ideas in the focus, and the best-known tutorials or surveys of it. Only titles you are certain of; each is looked up.` : ""}
Reply with JSON only: {"searches": ["…", …]${track === "general" ? ', "titles": ["…", …]' : ""}}`;

const pickPrompt = (topic, track, list) => `${topic}

Choose the works to write this lesson from: 5–8 of the list, best first (the first four whose full text can be opened are used). Prefer broad, clearly explanatory, well-established works that cover the lesson's focus over narrow, speculative or tangential ones; together they should cover as much of the focus as possible. A work on one species, disease or special case is a poor choice unless the focus is about it. Choose none that is off the topic, even if fewer than 5 are left.${track === "general" ? " This is a general machine-learning lesson: choose NO work about biology, medicine or another field of application; take the paper that introduced the idea, surveys and tutorials." : ""}

${list.map((c, i) => `[${i}] ${c.title} (${c.year}; ${c.venue}${c.cited == null ? "" : `; cited ${c.cited}`}${c.named ? "; known as a standard work on this topic" : ""})\n${c.abstract.slice(0, 500)}`).join("\n\n")}

Reply with JSON only: {"picks": [{"n": <number>, "why": "<what part of the lesson it covers, a few words>"}, …], "gaps": "<what of the focus none of them covers, or an empty string>"}`;

/**
 * Searches and picks: [{ url, title, …, why }], best first. `ask(label, prompt)` asks the small model.
 * Throws when a search service can't be reached at all, so an outage never looks like "nothing exists".
 */
export async function findSources(topic, track, ask) {
  let picks = [], gaps = "", model = null;
  for (const round of [1, 2]) {
    if (round === 2 && !gaps && picks.length >= 3) break;
    const plan = await ask("searches", planPrompt(topic, track, round === 2 ? gaps || "most of it" : ""));
    model = plan.model;
    const queries = (plan.out.searches ?? []).slice(0, 6);
    const got = track === "general" ? await fromArxivSearch((plan.out.titles ?? []).map(String).slice(0, 6), queries).then((ls) => ls.map((value) => ({ status: "fulfilled", value })), (reason) => [{ status: "rejected", reason }])
      : await Promise.allSettled(queries.flatMap((q) => (track === "bio" ? [europePMC(q, round === 1)] : [arxivWorks(q), europePMC(q, false)])));
    // A second search that fails leaves the first one's picks.
    if (!got.some((g) => g.status === "fulfilled")) { if (picks.length >= 2) break; throw new Error(`the searches failed: ${got[0]?.reason?.message ?? "none were proposed"}`); }
    // The works already chosen compete again; then round-robin over the searches, so each one's best hits are kept.
    const seen = new Map(picks.map((p) => [p.url, p])), lists = got.map((g) => g.value ?? []);
    for (let i = 0; i < PER_SEARCH; i++) for (const l of lists) if (l[i]?.abstract && !seen.has(l[i].url)) seen.set(l[i].url, l[i]);
    const list = [...seen.values()].slice(0, 45);
    if (!list.length) { gaps = "no open work was found"; continue; }
    const r = await ask("picks", pickPrompt(topic, track, list));
    picks = [...new Map((r.out.picks ?? []).filter((p) => Number.isInteger(p?.n) && list[p.n]).map((p) => [p.n, { ...list[p.n], why: String(p.why ?? "") }])).values()].slice(0, 8);
    gaps = String(r.out.gaps ?? "");
  }
  return { picks, gaps, model };
}
