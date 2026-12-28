// Citations with no DOM: a short plain-text one (Copy citation), BibTeX and RIS (for Zotero,
// EndNote, Mendeley…). Shared by the app and the tests. Papers carry `authors` as display names
// ("Jane Q. Doe", or "Doe, J. Q." from bioRxiv); older papers may have only the first 12.

const doiUrl = (p) => (p.doi ? `https://doi.org/${p.doi}` : p.url ?? "");
const year = (p) => String(p.year ?? (p.date ?? "").slice(0, 4) ?? "");
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/\.$/, "");

/**
 * An author's display name as { family, given }. Handles "Doe, J. Q.", "Jane Q. Doe", "Doe JQ"
 * (PubMed/Europe PMC short form), particles ("van der Berg") and single names (consortia).
 */
export function splitName(name) {
  const s = String(name ?? "").replace(/\s+/g, " ").trim();
  if (s.includes(",")) { const [family, ...rest] = s.split(","); return { family: family.trim(), given: rest.join(",").trim() }; }
  const short = s.match(/^(.+?) ([A-Z]{1,3})$/);                       // "Zhao Z", "de Vaan M"
  if (short) return { family: short[1], given: short[2].split("").join(". ") + "." };
  const parts = s.split(" ");
  if (parts.length === 1) return { family: s, given: "" };
  // Lower-case particles belong to the family name: "Ludwig van Beethoven" → "van Beethoven".
  let i = parts.length - 1;
  while (i > 1 && /^(van|von|der|den|de|del|della|di|da|du|la|le|dos|das|ten|ter|bin|al)$/.test(parts[i - 1])) i--;
  return { family: parts.slice(i).join(" "), given: parts.slice(0, i).join(" ") };
}

/** A citation key like "shah2026cell": first author's family name, year, first title word. */
export function citeKey(p) {
  const ascii = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const fam = ascii(p.authors?.[0] ? splitName(p.authors[0]).family : "paper") || "paper";
  const word = String(p.title ?? "").split(/[\s\-–—:/]+/).map(ascii).find((w) => w.length > 3 && !/^(with|from|that|this|their|into|using|towards?|through)$/.test(w)) ?? "";
  return `${fam}${year(p)}${word}`;
}

/** Escapes BibTeX's special characters (braces keep capitals as written). */
const bib = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/[{}]/g, "").replace(/\\/g, "\\textbackslash{}").replace(/([&%$#_])/g, "\\$1").replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}");

/** One BibTeX entry: @article for journals, @misc (with eprint fields where known) for preprints. */
export function bibtex(p, key = citeKey(p)) {
  const arxiv = p.url?.match(/arxiv\.org\/abs\/([^?#v]+(?:v\d+)?)/)?.[1]?.replace(/v\d+$/, "") ?? p.doi?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1];
  const authors = (p.authors ?? []).map((a) => { const { family, given } = splitName(a); return given ? `${bib(family)}, ${bib(given)}` : `{${bib(family)}}`; });
  const fields = [
    ["title", `{${bib(clean(p.title))}}`],
    ["author", authors.length ? `{${authors.join(" and ")}${(p.authorCount ?? 0) > authors.length ? " and others" : ""}}` : null],
    [p.preprint ? "howpublished" : "journal", p.venue ? `{${bib(p.venue)}}` : null],
    ["year", year(p) ? `{${year(p)}}` : null],
    ["doi", p.doi ? `{${p.doi}}` : null],
    ["url", `{${doiUrl(p)}}`],
    ...(arxiv ? [["eprint", `{${arxiv}}`], ["archivePrefix", "{arXiv}"]] : []),
    ["note", p.preprint ? "{Preprint}" : null],
  ].filter(([, v]) => v);
  return `@${p.preprint ? "misc" : "article"}{${key},\n${fields.map(([k, v]) => `  ${k} = ${v}`).join(",\n")}\n}\n`;
}

/** One RIS record: JOUR for journals, a preprint (TY  - GEN with M3) otherwise. */
export function ris(p) {
  const lines = [["TY", p.preprint ? "GEN" : "JOUR"]];
  for (const a of p.authors ?? []) { const { family, given } = splitName(a); lines.push(["AU", given ? `${family}, ${given}` : family]); }
  lines.push(["TI", clean(p.title)]);
  if (p.venue) lines.push([p.preprint ? "PB" : "JO", p.venue]);
  if (year(p)) lines.push(["PY", year(p)]);
  if (p.date) lines.push(["DA", p.date.replaceAll("-", "/")]);
  if (p.doi) lines.push(["DO", p.doi]);
  lines.push(["UR", doiUrl(p)]);
  if (p.preprint) lines.push(["M3", "Preprint"]);
  if (p.abstract) lines.push(["AB", clean(p.abstract)]);
  lines.push(["ER", ""]);
  return lines.map(([k, v]) => `${k}  - ${v}`.trimEnd()).join("\r\n") + "\r\n";
}

/** Several papers as one file; BibTeX keys are made unique (shah2026cell, shah2026cellb…). */
export function bibtexAll(papers) {
  const used = new Map();
  return papers.map((p) => {
    const base = citeKey(p), n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return bibtex(p, n ? base + String.fromCharCode(97 + n) : base);
  }).join("\n");
}
export const risAll = (papers) => papers.map(ris).join("\r\n");

/** "Doe J, Smith A, Lee K et al. (2026). Title. Venue (preprint). https://doi.org/…" */
export function citation(p) {
  const names = p.authors ?? [];
  const who = names.length > 3 || (p.authorCount ?? 0) > 3 ? `${names.slice(0, 3).join(", ")} et al.` : names.join(", ");
  return `${who ? `${who} ` : ""}(${year(p)}). ${clean(p.title)}. ${p.venue ?? ""}${p.preprint ? " (preprint)" : ""}. ${doiUrl(p)}`;
}
