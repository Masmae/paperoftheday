// Checking references before a lesson may cite them (no AI): a DOI against Crossref, an arXiv id
// against the arXiv API, and when the identifier is wrong, a Crossref title search. Verified works
// join the catalogue (learn/sources.json) under a stable id. A reference that can't be verified is
// never cited.
import { getText } from "./papers.mjs";

const words = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/<[^>]+>/g, " ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
/** Word overlap of two titles (Jaccard), 0–1. */
export function titleMatch(a, b) {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}
const clean = (s) => String(s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

function fromCrossref(m) {
  const first = m.author?.[0];
  return {
    doi: String(m.DOI).toLowerCase(), title: clean(m.title?.[0]), year: m.issued?.["date-parts"]?.[0]?.[0] ?? m.created?.["date-parts"]?.[0]?.[0] ?? null,
    firstAuthor: first?.family ?? first?.name ?? clean(m.author?.[0]?.literal) ?? null, authors: m.author?.length ?? 0,
    venue: clean(m["container-title"]?.[0] ?? m.publisher ?? ""), volume: m.volume ?? null, page: m.page ?? null, type: m.type,
  };
}

/** Crossref's record of a DOI, or null. */
export async function crossref(doi) {
  try { return fromCrossref(JSON.parse(await getText(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { tries: 2 })).message); } catch { return null; }
}
/** The best Crossref match for a title (and first author, year), or null. */
export async function crossrefSearch(title, author = "", year = null) {
  try {
    const q = encodeURIComponent(`${title} ${author ?? ""}`.trim());
    const items = JSON.parse(await getText(`https://api.crossref.org/works?query.bibliographic=${q}&rows=5`, { tries: 2 })).message.items ?? [];
    const best = items.map(fromCrossref).map((x) => ({ x, s: titleMatch(x.title, title) - (year && x.year && Math.abs(x.year - year) > 1 ? 0.3 : 0) })).sort((a, b) => b.s - a.s)[0];
    return best && best.s >= 0.75 ? best.x : null;
  } catch { return null; }
}
/** arXiv's record of an id, or null. */
export async function arxiv(id) {
  try {
    const xml = await getText(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`, { tries: 2 });
    const entry = xml.match(/<entry>([\s\S]*?)<\/entry>/)?.[1];
    if (!entry || /<title>Error<\/title>/.test(entry)) return null;
    const title = clean(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
    const year = Number(entry.match(/<published>(\d{4})/)?.[1]) || null;
    const authors = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((x) => clean(x[1]));
    return { arxiv: id.replace(/v\d+$/, ""), title, year, firstAuthor: authors[0]?.split(" ").at(-1) ?? null, authors: authors.length, venue: `arXiv:${id.replace(/v\d+$/, "")}` };
  } catch { return null; }
}

/**
 * Verifies a reference a model proposed: { doi?, arxiv?, title, firstAuthor?, year? }. Returns the
 * verified record ({ doi | arxiv, title, year, firstAuthor, venue, url }) or null. The title must
 * match the record (a real DOI attached to the wrong paper fails); a wrong DOI is rescued by a title
 * search only when the match is near-exact.
 */
export async function verifyRef(ref) {
  const want = ref?.title ?? "";
  if (ref?.arxiv) {
    const a = await arxiv(String(ref.arxiv).replace(/^arxiv:/i, ""));
    if (a && titleMatch(a.title, want) >= 0.5) return { ...a, url: `https://arxiv.org/abs/${a.arxiv}` };
  }
  if (ref?.doi) {
    const c = await crossref(String(ref.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, ""));
    if (c && titleMatch(c.title, want) >= 0.5 && (!ref.year || !c.year || Math.abs(c.year - ref.year) <= 2)) return { ...c, url: `https://doi.org/${c.doi}` };
  }
  if (want) {
    const s = await crossrefSearch(want, ref.firstAuthor, ref.year);
    if (s) return { ...s, url: `https://doi.org/${s.doi}` };
  }
  return null;
}

/** The catalogue title of a verified record: "Raj et al. (2006) Stochastic mRNA synthesis in mammalian cells. PLoS Biology". */
export const catalogTitle = (r) => `${r.firstAuthor ?? "Anonymous"}${r.authors > 1 ? " et al." : ""} (${r.year ?? "n.d."}) ${r.title.replace(/[.\s]+$/, "")}${r.venue ? `. ${r.venue}` : ""}`;

/**
 * Adds a verified record to the catalogue (a Map id → { id, title, url }) and returns its id: the
 * existing id when the URL is already there, else first author + year (+ a letter when taken).
 */
export function addToCatalog(catalog, r) {
  for (const s of catalog.values()) if (s.url.toLowerCase() === r.url.toLowerCase()) return s.id;
  const base = `${words(r.firstAuthor ?? "ref")[0] ?? "ref"}${r.year ?? ""}`;
  let id = base, n = 0;
  while (catalog.has(id)) id = `${base}${"bcdefghijklmnopqrstuvwxyz"[n++]}`;
  catalog.set(id, { id, title: catalogTitle(r), url: r.url });
  return id;
}
