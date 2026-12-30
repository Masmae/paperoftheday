// The catalogue of works lessons cite (learn/sources.json): each found work gets a stable id.
const words = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);

/** The catalogue title of a found work: "Raj et al. (2006) Stochastic mRNA synthesis in mammalian cells. PLoS Biology". */
export const catalogTitle = (r) => `${r.firstAuthor ?? "Anonymous"}${r.authors > 1 ? " et al." : ""} (${r.year ?? "n.d."}) ${r.title.replace(/[.\s]+$/, "")}${r.venue ? `. ${r.venue}` : ""}`;

/**
 * Adds a found work to the catalogue (a Map id → { id, title, url }) and returns its id: the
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
