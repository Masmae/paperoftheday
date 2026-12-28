// The text of an openly licensed paper, in sections, for Listen (no DOM, no AI). From JATS XML
// (bioRxiv, medRxiv, Europe PMC) or arXiv's HTML. Figures, tables, formulas and citation markers are
// left out: they don't read aloud. Returns [{ heading, text }] or [] when there's no structure.

const decode = (s) => s.replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const plain = (s) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+([,.;:)])/g, "$1").replace(/[([]\s*[;,–\-\s]*[)\]]/g, "").replace(/\s+([,.;:)])/g, "$1").replace(/\s+/g, " ").trim();
const MIN = 400;

/** Sections of a JATS article body: each top-level <sec> with its title and paragraphs. */
export function jatsSections(xml) {
  const body = String(xml ?? "").match(/<body[\s\S]*<\/body>/i)?.[0];
  if (!body) return [];
  const clean = body.replace(/<(fig|table-wrap|disp-formula|inline-formula|xref|supplementary-material|fn-group|ref-list)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(xref|graphic|inline-graphic)\b[^>]*\/>/gi, " ");
  const out = [];
  // Top-level sections: walk the body, tracking <sec> depth.
  const re = /<sec\b[^>]*>|<\/sec>/gi;
  let depth = 0, start = -1, m;
  while ((m = re.exec(clean))) {
    if (m[0][1] !== "/") { if (depth++ === 0) start = m.index; }
    else if (--depth === 0 && start >= 0) {
      const sec = clean.slice(start, m.index);
      const heading = plain(sec.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      const paras = [...sec.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((x) => plain(x[1])).filter((x) => x.length > 20);
      if (paras.length) out.push({ heading, text: paras.join("\n\n") });
      start = -1;
    }
  }
  if (!out.length) {
    const paras = [...clean.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((x) => plain(x[1])).filter((x) => x.length > 20);
    if (paras.length) out.push({ heading: "", text: paras.join("\n\n") });
  }
  return out.reduce((n, s) => n + s.text.length, 0) >= MIN ? out : [];
}

/** Sections of an arXiv (LaTeXML) HTML page. */
export function htmlSections(html) {
  const article = String(html ?? "").match(/<article[\s\S]*<\/article>/i)?.[0];
  if (!article) return [];
  const clean = article.replace(/<(figure|table|math|cite|script|style|nav|footer)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<section[^>]*ltx_bibliography[\s\S]*$/i, " ");
  const out = [];
  for (const part of clean.split(/<section\b[^>]*class="[^"]*ltx_section[^"]*"[^>]*>/i).slice(1)) {
    const heading = plain(part.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? "").replace(/^\d+\s*/, "");
    const paras = [...part.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((x) => plain(x[1])).filter((x) => x.length > 20);
    if (paras.length) out.push({ heading, text: paras.join("\n\n") });
  }
  return out.reduce((n, s) => n + s.text.length, 0) >= MIN ? out : [];
}
