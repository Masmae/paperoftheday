// The key figure of a paper (a pilot): taken only from structured full text that names each
// figure's image and caption, never cropped from a PDF and never generated.
//
//   bioRxiv/medRxiv JATS XML   image  https://www.biorxiv.org/content/biorxiv/early/…/<id>/F2.large.jpg
//   Europe PMC open access     image  https://cdn.ncbi.nlm.nih.gov/pmc/blobs/… (from the XML's cloudpmc path)
//   arXiv HTML                 image  https://arxiv.org/html/<id>v1/x2.png (or .svg)
//
// Each figure keeps its label, caption, source and licence. Only openly licensed figures (Creative
// Commons, CC0, public domain) are shown in the app; anything else (arXiv's default licence,
// "no reuse", unknown) is linked to instead of embedded. Pure functions, tested with fixtures.
import { clean, decodeEntities } from "./pick.mjs";

const MAX_CAPTION = 1200;
const cut = (s, n) => (s.length > n ? s.slice(0, s.lastIndexOf(" ", n - 1) > n * 0.6 ? s.lastIndexOf(" ", n - 1) : n - 1) + "…" : s);
const attr = (tag, name) => decodeEntities(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "");

/** "Fig. 2", "Figure 2:", "FIGURE 2." → "Figure 2"; supplementary ones keep their S ("Figure S3"). */
export function figureLabel(s) {
  const str = String(s ?? "");
  const m = str.match(/\b(?:fig(?:ure)?)\.?\s*(S?\d+[A-Za-z]?)\b/i);
  if (!m) return null;
  const n = m[1].toUpperCase();
  return `Figure ${/supplement|extended data/i.test(str) && !n.startsWith("S") ? `S${n}` : n}`;
}
const isSupplementary = (f) => /^Figure S/i.test(f.label) || /supplement|extended data/i.test(f.rawLabel ?? "");

/**
 * A licence from a URL or text: { name, url, open }. `open` means Creative Commons / CC0 / public
 * domain, which allows showing the figure with attribution; everything else is link-only.
 */
export function licenseFrom(text) {
  const s = String(text ?? "");
  const cc = s.match(/creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/(\d\.\d)/i);
  if (cc) {
    if (cc[1].toLowerCase() === "publicdomain") return { name: cc[2].toLowerCase() === "zero" ? `CC0 ${cc[3]}` : "Public domain", url: `https://creativecommons.org/publicdomain/${cc[2].toLowerCase()}/${cc[3]}/`, open: true };
    return { name: `CC ${cc[2].toUpperCase()} ${cc[3]}`, url: `https://creativecommons.org/licenses/${cc[2].toLowerCase()}/${cc[3]}/`, open: true };
  }
  // bioRxiv/medRxiv API values: cc_by, cc_by_nc, cc_by_nd, cc_by_nc_nd, cc0, cc_no (no reuse), none.
  const api = s.trim().toLowerCase().match(/^cc(0|_by(?:_nc)?(?:_nd|_sa)?)$/);
  if (api) return api[1] === "0" ? { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", open: true }
    : { name: `CC ${api[1].slice(1).replaceAll("_", "-").toUpperCase()} 4.0`, url: `https://creativecommons.org/licenses/${api[1].slice(1).replaceAll("_", "-")}/4.0/`, open: true };
  const named = s.match(/\bCC[ -]?(BY(?:[ -](?:NC|ND|SA))*)\s*(\d\.\d)?/i);
  if (named) {
    const kind = named[1].toUpperCase().replace(/ /g, "-"), v = named[2] ?? "4.0";
    return { name: `CC ${kind} ${v}`, url: `https://creativecommons.org/licenses/${kind.toLowerCase()}/${v}/`, open: true };
  }
  if (/\bCC0\b|public domain/i.test(s)) return { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", open: true };
  if (/Creative Commons Attribution/i.test(s)) return { name: "CC BY", url: "https://creativecommons.org/licenses/by/4.0/", open: true };
  return null;
}

/** The licence of a JATS article (bioRxiv/medRxiv or Europe PMC): its <license> element, or null. */
export function jatsLicense(xml) {
  const lic = String(xml).match(/<license\b[\s\S]*?<\/license>|<license\b[^>]*\/>/)?.[0];
  if (!lic) return null;
  return licenseFrom(lic) ?? { name: clean(lic).slice(0, 120) || "See the paper", url: null, open: false };
}

/**
 * Figures in a JATS article: [{ id, label, title, caption, image, href }]. `imageFor(fig)` turns a
 * figure's markup into an image URL (or null), since each publisher stores images differently.
 */
export function jatsFigures(xml, imageFor) {
  const out = [];
  for (const m of String(xml).matchAll(/<fig\b([^>]*)>([\s\S]*?)<\/fig>/g)) {
    const [, attrs, body] = m;
    const rawLabel = clean(body.match(/<label>([\s\S]*?)<\/label>/)?.[1] ?? "");
    const label = figureLabel(rawLabel) ?? figureLabel(`Figure ${out.length + 1}`);
    const cap = body.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/)?.[1] ?? "";
    const title = clean(cap.match(/<title\b[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? "");
    const caption = cut(clean(cap.replace(/<title\b[^>]*>[\s\S]*?<\/title>/, "")), MAX_CAPTION);
    const fig = { id: attr(`<fig${attrs}>`, "id"), hwpId: attr(`<fig${attrs}>`, "hwp:id"), rawLabel, label, title, caption, body };
    const image = imageFor(fig);
    out.push({ id: fig.id, label, rawLabel, title, caption, image });
  }
  return out;
}

/**
 * bioRxiv/medRxiv: a figure's image from the article's JATS URL and the figure's HighWire id (F1, F2…).
 * …/content/early/2026/12/21/2026.12.18.26370668.source.xml → …/content/medrxiv/early/2026/12/21/2026.12.18.26370668/F2.large.jpg
 */
export function biorxivImage(jatsUrl, hwpId) {
  const m = String(jatsUrl ?? "").match(/^https:\/\/www\.(biorxiv|medrxiv)\.org\/content\/(?:(?:bio|med)rxiv\/)?early\/(\d{4}\/\d{2}\/\d{2})\/([^/]+?)\.source\.xml$/);
  if (!m || !/^F\d+$/.test(hwpId ?? "")) return null;
  return `https://www.${m[1]}.org/content/${m[1]}/early/${m[2]}/${m[3]}/${hwpId}.large.jpg`;
}

/** Europe PMC: the PMC CDN image named by the graphic's cloudpmc path (when the XML has one). */
export function pmcImage(figBody) {
  const graphics = [...figBody.matchAll(/<graphic\b[^>]*>(?:\s*<\?cloudpmc-path\s+([^?\s]+)\s*\?>)?/g)];
  for (const g of graphics) {
    if (/content-type="thumb"/.test(g[0])) continue;
    const path = g[1] ?? figBody.slice(g.index).match(/<\?cloudpmc-path\s+([^?\s]+\.(?:jpe?g|png|gif))\s*\?>/)?.[1];
    if (path && /^blobs\/[\w/.-]+\.(jpe?g|png|gif)$/i.test(path)) return `https://cdn.ncbi.nlm.nih.gov/pmc/${path}`;
  }
  return null;
}

/** The licence an arXiv HTML page states in its header ("License: CC BY 4.0"), or arXiv's default (link only). */
export function arxivLicense(html) {
  const s = String(html);
  const stated = s.match(/License:\s*([^<\n]+)/)?.[1]?.trim();
  const link = s.match(/href="(https?:\/\/creativecommons\.org\/[^"]+)"/)?.[1];
  return licenseFrom(link ?? stated) ?? { name: stated || "arXiv licence", url: "https://info.arxiv.org/help/license/index.html", open: false };
}

/**
 * Figures in an arXiv HTML page (LaTeXML): [{ id, label, title, caption, image }]. Images are
 * resolved against `pageUrl` (https://arxiv.org/html/<id>), honouring a <base href>.
 */
export function arxivFigures(html, pageUrl) {
  const s = String(html);
  const base = s.match(/<base\s+href="([^"]+)"/)?.[1];
  const out = [];
  for (const m of s.matchAll(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/g)) {
    const [, attrs, body] = m;
    if (!/ltx_figure\b/.test(attrs) || /ltx_table\b/.test(attrs)) continue;
    const capHtml = body.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/)?.[1] ?? "";
    const tag = clean(capHtml.match(/<span class="ltx_tag[^"]*">([\s\S]*?)<\/span>/)?.[1] ?? "");
    const label = figureLabel(tag);
    if (!label) continue;
    const text = clean(capHtml.replace(/<span class="ltx_tag[^"]*">[\s\S]*?<\/span>/, ""));
    const bold = clean(capHtml.match(/<span[^>]*ltx_font_bold[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? "");
    const title = bold && text.startsWith(bold) && bold.length > 12 ? bold : "";
    const caption = cut((title ? text.slice(title.length) : text).trim(), MAX_CAPTION);
    const src = body.match(/<img\b[^>]*\ssrc="([^"]+)"/)?.[1] ?? body.match(/<object\b[^>]*\sdata="([^"]+)"/)?.[1];
    let image = null;
    if (src && !/^data:/i.test(src)) {
      try {
        const root = /^\d{4}\.\d{4,5}v\d+\//.test(src) ? "https://arxiv.org/html/" : base ? new URL(base, pageUrl).href : pageUrl.replace(/\/?$/, "/");
        image = new URL(src, root).href;
      } catch { image = null; }
    }
    out.push({ id: attr(`<figure${attrs}>`, "id"), label, rawLabel: tag, title, caption, image: image && /^https:\/\/arxiv\.org\//.test(image) ? image : null });
  }
  return out;
}

/**
 * The key figure among `figures`: the one the summary named (`wanted`, e.g. "Figure 3"), else the
 * second main figure (the first is usually an overview diagram), else the first. Supplementary
 * figures are only used when they are named.
 */
export function chooseFigure(figures, wanted = null) {
  const list = (figures ?? []).filter((f) => f.label && (f.caption || f.title));
  const want = figureLabel(wanted);
  if (want) { const f = list.find((x) => x.label === want); if (f) return f; }
  const main = list.filter((f) => !isSupplementary(f));
  return main[1] ?? main[0] ?? null;
}

/**
 * What a paper stores about its key figure. `embed` is true only with an open licence and an
 * image URL; otherwise the app links to `link` (the paper's full text) instead.
 */
export function figureRecord(fig, { source, license, link, credit, why = null }) {
  if (!fig) return null;
  const embed = !!(fig.image && license?.open);
  return {
    label: fig.label, ...(fig.title ? { title: fig.title } : {}), caption: fig.caption,
    ...(embed ? { image: fig.image } : {}), link, source,
    license: license ? { name: license.name, ...(license.url ? { url: license.url } : {}) } : null,
    embed, credit, ...(why ? { why } : {}),
  };
}
