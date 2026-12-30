// What a lesson's sources actually say, fetched when a lesson is written and checked (never stored
// in the repo): the abstract, or the open full text only when its licence allows reuse (CC BY or
// CC0; not the NC or ND variants, and not "free to read"). The writer states facts from it, and the
// checker holds the lesson to it. Europe PMC for papers with a DOI, the arXiv API for arXiv papers.
import { getText } from "./papers.mjs";

const MAX = 40000;      // characters of full text per source
/** Whether a licence lets us give the full text to a model: "cc by", "cc0"; anything else, or none stated, doesn't. */
export const mayUseFullText = (licence) => /^(cc[ -]?by([ -]?\d(\.\d)?)?|cc[ -]?0|public domain)$/i.test(String(licence ?? "").trim());

export const untag = (s) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
/** The main text of a JATS article: no figures, tables, display formulas, references or methods. */
export function mainText(xml) {
  const body = xml.match(/<body[\s\S]*?<\/body>/)?.[0] ?? "";
  return untag(body.replace(/<(table-wrap|fig|disp-formula)\b[\s\S]*?<\/\1>/g, " ").replace(/<\/(p|title)>/g, "\n"))
    .split(/\n\s*(?:Online )?(?:Materials and )?Methods\s*\n/i)[0].replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, MAX);
}

async function fromEuropePMC(doi) {
  const r = JSON.parse(await getText(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(`DOI:"${doi}"`)}&format=json&resultType=core&pageSize=1`)).resultList?.result?.[0];
  if (!r || String(r.doi).toLowerCase() !== doi.toLowerCase()) return null;
  const licence = r.license ?? null, abstract = untag(r.abstractText ?? "").trim();
  if (mayUseFullText(licence) && r.pmcid) {
    // Two archives with the same article XML: when one is down, the other answers.
    for (const url of [`https://www.ebi.ac.uk/europepmc/webservices/rest/${r.pmcid}/fullTextXML`, `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&id=${r.pmcid.replace(/^PMC/, "")}`]) try {
      const text = mainText(await getText(url, { timeout: 90000 }));
      if (text.length > 3000) return { use: "full text", licence, text: `${abstract}\n${text}` };
    } catch { /* the next archive, or the abstract then */ }
  }
  return abstract ? { use: "abstract", licence, text: abstract } : null;
}
/** The main text of arXiv's HTML version: formulas as $LaTeX$, no figures, tables, references or appendices. */
export function arxivText(html) {
  const doc = (html.match(/<article[\s\S]*<\/article>/)?.[0] ?? "").split(/<section[^>]*class="[^"]*ltx_(?:bibliography|appendix)/)[0];
  return untag(doc.replace(/<(script|style|figure|nav|table class="ltx_tabular)\b[\s\S]*?<\/(script|style|figure|nav|table)>/g, " ")
    .replace(/<math\b[^>]*?alttext="([^"]*)"[\s\S]*?<\/math>/g, (_, tex) => ` $${tex}$ `).replace(/<\/(p|h\d|div|section)>/g, "\n"))
    .replace(/&nbsp;|\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, MAX);
}
async function fromArxiv(id) {
  const bare = id.replace(/v\d+$/, "");
  const record = await getText(`https://oaipmh.arxiv.org/oai?verb=GetRecord&identifier=oai:arXiv.org:${bare}&metadataPrefix=arXiv`);
  const abstract = untag(record.match(/<abstract>([\s\S]*?)<\/abstract>/)?.[1] ?? "").trim();
  const url = record.match(/<license>([^<]*)<\/license>/)?.[1] ?? "";
  const licence = /creativecommons\.org\/licenses\/by\/\d/.test(url) ? "cc by" : /creativecommons\.org\/publicdomain\/zero/.test(url) ? "cc0" : null;
  if (mayUseFullText(licence)) {
    for (const site of ["https://arxiv.org/html/", "https://ar5iv.labs.arxiv.org/html/"]) try {     // ar5iv has the older papers
      const text = arxivText(await getText(`${site}${bare}`, { timeout: 90000 }));
      if (text.length > 3000) return { use: "full text", licence, text: `${abstract}\n${text}` };
    } catch { /* the next site, or the abstract then */ }
  }
  return abstract ? { use: "abstract", licence, text: abstract } : null;
}

/** The evidence for a lesson's sources: { text (for a prompt), used: [{ id, use, licence }] }. A source without any is listed as such. */
export async function evidenceFor(ids, catalog) {
  const got = await Promise.all(ids.map(async (id) => {
    const url = catalog.get(id)?.url ?? "";
    const doi = url.match(/doi\.org\/(10\..+)$/)?.[1], arxiv = url.match(/arxiv\.org\/abs\/([\w./-]+)$/)?.[1];
    try { return { id, ...(doi ? await fromEuropePMC(decodeURIComponent(doi)) : arxiv ? await fromArxiv(arxiv) : null) }; } catch { return { id }; }
  }));
  return {
    text: got.map((g) => `=== ${g.id}: ${catalog.get(g.id)?.title}\n${g.text ? `(${g.use})\n${g.text}` : "(no text available: say nothing about what this study did or found beyond its title)"}`).join("\n\n"),
    used: got.map((g) => ({ id: g.id, use: g.use ?? "none", licence: g.licence ?? null })),
  };
}
