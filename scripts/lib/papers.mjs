// Shared by the daily pick (fetch-papers.mjs) and on-demand summaries (ondemand.mjs):
// fetching with timeouts, open full text (bioRxiv/medRxiv XML or PDF, arXiv HTML or PDF, Europe PMC
// open access), the Gemini API (chat, key check), the structured AI summary (only ever
// from full text) and the paper's key figure (only from structured full text, see figure.mjs).
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeSummary, trimForSummary } from "./pick.mjs";
import { tidyAll } from "../../js/math.js";
import { redact } from "../../js/redact.js";
export { redact };
import { jatsSections, htmlSections } from "./listen.mjs";
import { jatsFigures, jatsLicense, biorxivImage, pmcImage, arxivFigures, arxivLicense, licenseFrom, chooseFigure, figureRecord } from "./figure.mjs";

// Gemini through its OpenAI-compatible endpoint, with a key from Google AI Studio (GEMINI_API_KEY).
export const AI_KEY_NAME = "GEMINI_API_KEY";
export const aiKey = () => process.env[AI_KEY_NAME];
export const AI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const AI_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models";
// First that answers wins. The curator is one request a day, so it gets the stronger Flash;
// summaries (up to ~15 a day) go to Flash-Lite first, which has the larger daily allowance.
export const CURATOR_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"];
export const SUMMARY_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];
// The strongest models first (newest free-tier Gemini models, then the Flash models). Used for the
// lessons' scientific review and for drafting important lessons; Flash-Lite does the bulk work.
export const STRONG_MODELS = ["gemini-helium", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash"];
export const LITE_MODELS = ["gemini-3.5-flash-lite"];
// Bulk work (briefs, assessment, repairs): Flash-Lite, and when it is busy the newest models, which have their own quotas.
export const BULK_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-helium"];
// OpenCode Go (optional, OPENCODE_API_KEY): models named "opencode/<model>", e.g. "opencode/glm-5.3",
// "opencode/kimi-k3.1-pro", "opencode/gemini-4-argon". Listed in OPENCODE_MODELS (comma-separated)
// they join the end of the strong list.
export const OPENCODE_KEY_NAME = "OPENCODE_API_KEY";
export const opencodeModels = () => (process.env[OPENCODE_KEY_NAME] ? (process.env.OPENCODE_MODELS ?? "opencode/glm-5.3,opencode/kimi-k3.1-pro,opencode/gemini-4-argon").split(",").map((x) => x.trim()).filter(Boolean) : []);
const SESSION = `potd-${process.env.GITHUB_RUN_ID ?? Date.now().toString(36)}`;

/**
 * Where a model is served: an OpenAI-compatible chat endpoint, its key and extra headers. Gemini
 * models go to Google's endpoint with GEMINI_API_KEY; "opencode/…" models to OpenCode
 * (OPENCODE_BASE_URL, default https://opencode.ai/zen/go/v1) with OPENCODE_API_KEY and the session header.
 */
export function providerFor(model) {
  if (model.startsWith("opencode/")) {
    return { url: `${(process.env.OPENCODE_BASE_URL || "https://opencode.ai/zen/go/v1").replace(/\/$/, "")}/chat/completions`, key: process.env[OPENCODE_KEY_NAME], keyName: OPENCODE_KEY_NAME,
      model: model.slice("opencode/".length), headers: { "x-opencode-session": SESSION }, gemini: false };
  }
  return { url: AI_URL, key: aiKey(), keyName: AI_KEY_NAME, model, headers: {}, gemini: true };
}
const UA = "paperoftheday/1.0 (+https://github.com/Masmae/paperoftheday)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const why = (e) => (e.name === "TimeoutError" ? "timed out" : e.cause?.code ?? e.message);

/** GET a URL as text: a timeout per try, retries on 5xx/429/network errors, fails at once on other 4xx. */
export async function getText(url, { tries = 3, timeout = 30000 } = {}) {
  for (let i = 1; ; i++) {
    let res;
    try {
      res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(timeout) });
      if (res.ok) return await res.text();
    } catch (e) {
      if (i >= tries) throw new Error(`${why(e)} ${url}`);
      await sleep(2000 * i);
      continue;
    }
    if ((res.status < 500 && res.status !== 429) || i >= tries) throw new Error(`${res.status} ${url}`);
    await sleep(2000 * i);
  }
}

/** Runs `fn` over `items`, `limit` at a time; a failed item yields `fallback` and is counted. */
export async function mapLimit(items, limit, fn, fallback = null) {
  const out = new Array(items.length);
  let next = 0, failed = 0, firstError = null;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i]); } catch (e) { out[i] = fallback; failed++; firstError ??= e.message; }
    }
  }));
  return { results: out, failed, firstError };
}

// ---------------------------------------------------------------- Gemini

export const aiHeaders = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": UA });
/** Gemini errors come as { error } or [{ error }]. */
export const apiError = (data) => redact((Array.isArray(data) ? data[0] : data)?.error?.message ?? data?.message ?? "");

// Models that timed out, don't exist or are out of quota in this run: later calls skip them
// instead of waiting minutes for the same failure.
const deadModels = new Set();
// Models still "high demand" (503) after the retries: skipped for 10 minutes instead of costing minutes per call.
const busyUntil = new Map();
/** Forget which models were busy (before trying a list again after a pause). */
export const clearBusy = () => busyUntil.clear();

// Called once per request actually sent (retries included), so the daily ledger (lib/ledger.mjs) counts attempts.
let onRequest = null;
export const setRequestHook = (fn) => { onRequest = fn; };

/** One chat completion. Throws with the API's own message (e.g. "429 Resource has been exhausted"). */
export async function chat(model, messages, { maxTokens = 8000, timeout = 4 * 60 * 1000, effort = "low" } = {}) {
  const pv = providerFor(model);
  if (!pv.key) throw new Error(`${pv.keyName} isn't set`);
  if (deadModels.has(model)) throw new Error("skipped: it failed earlier in this run");
  if ((busyUntil.get(model) ?? 0) > Date.now()) throw new Error("503 skipped: busy (high demand) a few minutes ago");
  let res, data;
  for (let attempt = 1; ; attempt++) {
    onRequest?.(model);
    try {
      res = await fetch(pv.url, {
        method: "POST", headers: { ...aiHeaders(pv.key), ...pv.headers },
        body: JSON.stringify({ model: pv.model, max_tokens: maxTokens, ...(pv.gemini ? { reasoning_effort: effort } : {}), response_format: { type: "json_object" }, messages }),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      if (e.name === "TimeoutError") deadModels.add(model);
      throw new Error(redact(`request failed: ${why(e)}`));
    }
    data = await res.json().catch(() => ({}));
    // 429: a per-minute limit passes within a minute, so wait and retry; a per-day limit lasts until
    // midnight Pacific, so the model is skipped for the rest of the run. "High demand" (503) is common
    // on the free tier and passes within a minute or two: wait up to three times.
    const quota = res.status === 429 ? JSON.stringify(data) : "";
    if (res.status === 429 && /PerMinute/i.test(quota) && attempt <= 3) { await sleep(65000); continue; }
    if ((res.status === 429 && attempt === 1 && !/PerDay/i.test(quota)) || (res.status === 503 && attempt <= 3)) { await sleep(20000 * attempt); continue; }
    break;
  }
  if (!res.ok) {
    if ([402, 403, 404, 429].includes(res.status)) deadModels.add(model);
    if (res.status === 503) busyUntil.set(model, Date.now() + 10 * 60 * 1000);
    if (res.status === 429 && /PerDay/i.test(JSON.stringify(data))) throw new Error(`429 daily quota used up for ${model}`);
    throw new Error(redact(`${res.status} ${apiError(data) || res.statusText || ""}`.trim()));
  }
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text.includes("{")) throw new Error(`no answer (finish: ${data.choices?.[0]?.finish_reason ?? "?"}, ${text.length} chars)`);
  return { text, usage: data.usage };
}

/** The JSON object inside a model's reply. */
export const parseJSON = (text) => JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));

/**
 * Whether Gemini accepts the key, before we spend time on it: { ok, state, error? }.
 * 400/401/403 (invalid or revoked key) stop all AI work for the run; anything else is only noted.
 */
export async function checkAI() {
  const key = aiKey();
  if (!key) return { ok: false, state: "nokey", error: `no ${AI_KEY_NAME} secret` };
  try {
    const res = await fetch(`${AI_MODELS_URL}?pageSize=1`, { headers: { "x-goog-api-key": key, "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
    const data = await res.json().catch(() => ({}));
    if ([400, 401, 403].includes(res.status)) return { ok: false, state: "denied", error: `${res.status} ${apiError(data) || "key not accepted"}`.trim() };
    if (!res.ok) return { ok: true, state: "unknown", error: `key check answered ${res.status}` };
    return { ok: true, state: "ok" };
  } catch (e) { return { ok: true, state: "unknown", error: `key check failed: ${why(e)}` }; }
}

// ---------------------------------------------------------------- full text + AI summary

const stripXml = (x) => x.replace(/<(script|style|ref-list|back|nav|header|footer)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

const MIN_TEXT = 5000;                                   // shorter = only metadata or an error page
const enough = (t) => (t && t.length >= MIN_TEXT ? t : null);

/** A JATS XML file: { text (the body), xml }, or null (missing body, error page, metadata only). */
async function jatsDoc(url) {
  try {
    const xml = await getText(url, { tries: 2 });
    if (!/<article[\s>]/.test(xml)) return null;          // an HTML "not found" page
    const body = xml.match(/<body[\s\S]*<\/body>/i)?.[0];
    const text = body ? enough(stripXml(body)) : null;
    return text ? { text, xml } : null;
  } catch { return null; }
}

/** Text of a PDF via pdftotext (poppler), or null. */
async function pdfText(url) {
  let dir;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
    if (!res.ok || !/pdf/i.test(res.headers.get("content-type") ?? "")) return null;
    dir = mkdtempSync(join(tmpdir(), "potd-"));
    const file = join(dir, "paper.pdf");
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    const text = execFileSync("pdftotext", ["-q", "-enc", "UTF-8", file, "-"], { maxBuffer: 128 * 1024 * 1024, timeout: 60000 }).toString();
    return enough(text.replace(/\s+/g, " ").trim());
  } catch (e) { console.warn(`pdf: ${why(e)}`); return null; }
  finally { if (dir) rmSync(dir, { recursive: true, force: true }); }
}

/** bioRxiv/medRxiv full text from JATS, with its figures (image URLs from the JATS address) and licence. */
function fromBiorxivJats(doc, url, name, apiLicense, link) {
  return {
    text: doc.text, source: `${name} full text`, link,
    figures: jatsFigures(doc.xml, (fig) => biorxivImage(url, fig.hwpId)),
    license: jatsLicense(doc.xml) ?? licenseFrom(apiLicense),
    sections: jatsSections(doc.xml),
  };
}

/**
 * Open full text when available: bioRxiv/medRxiv (XML, else PDF), arXiv (HTML, else PDF), or Europe
 * PMC open access. Returns { text, source, figures?, license?, link?, sections? } or null (sections: the
 * structured text for Listen, see listen.mjs); figures come only
 * from the structured sources (XML/HTML), never from PDFs.
 */
export async function fullText(p) {
  try {
    // bioRxiv/medRxiv DOIs use 10.1101 (older) or 10.64898 (since late 2025).
    if (p.jatsxml || (p.doi && (/^10\.(1101|64898)\//.test(p.doi) || /^(bio|med)rxiv$/i.test(p.venue ?? "")))) {
      const named = /medrxiv/i.test(p.jatsxml ?? p.venue ?? "") ? "medRxiv" : "bioRxiv";
      if (p.jatsxml) {
        const d = await jatsDoc(p.jatsxml);
        if (d) return fromBiorxivJats(d, p.jatsxml, named, p.license, p.url ?? `https://doi.org/${p.doi}`);
      }
      for (const server of p.doi ? ["biorxiv", "medrxiv"] : []) {
        const versions = await getText(`https://api.biorxiv.org/details/${server}/${p.doi}`, { tries: 2 }).then((x) => JSON.parse(x).collection ?? []).catch(() => []);
        if (!versions.length) continue;
        const name = server === "medrxiv" ? "medRxiv" : "bioRxiv";
        const latest = versions.at(-1);
        const page = (v) => `https://www.${server}.org/content/${p.doi}v${v.version}.full`;
        // The newest XML sometimes lacks the body (or isn't processed yet): fall back to its PDF, then older versions' XML.
        let d = await jatsDoc(latest.jatsxml);
        if (d) return fromBiorxivJats(d, latest.jatsxml, name, latest.license, page(latest));
        const t = await pdfText(`https://www.${server}.org/content/${p.doi}v${latest.version}.full.pdf`);
        if (t) return { text: t, source: `${name} full text (PDF)` };
        for (const v of versions.slice(0, -1).reverse()) {
          d = await jatsDoc(v.jatsxml);
          if (d) return { ...fromBiorxivJats(d, v.jatsxml, name, v.license, page(v)), source: `${name} full text (v${v.version})` };
        }
        break;
      }
    }
    // arXiv: from the abs URL, or a DataCite arXiv DOI (10.48550/arXiv.<id>, as Europe PMC lists them).
    const arxivId = p.url?.match(/arxiv\.org\/abs\/([^?#]+)/)?.[1] ?? p.doi?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1];
    if (arxivId) {
      const pageUrl = `https://arxiv.org/html/${arxivId}`;
      const html = await getText(pageUrl, { tries: 2 }).catch(() => "");
      const t = enough(stripXml(html.match(/<article[\s\S]*<\/article>/i)?.[0] ?? html));
      if (t) return { text: t, source: "arXiv full text", link: pageUrl, figures: arxivFigures(html, pageUrl), license: arxivLicense(html), sections: htmlSections(html) };
      const pdf = await pdfText(`https://arxiv.org/pdf/${arxivId}`);
      if (pdf) return { text: pdf, source: "arXiv full text (PDF)" };
    }
    if (p.doi) {
      const s = JSON.parse(await getText(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:%22${encodeURIComponent(p.doi)}%22&format=json&resultType=lite`));
      const hit = s.resultList?.result?.[0];
      if (hit?.pmcid && hit.isOpenAccess === "Y") {
        const xml = await getText(`https://www.ebi.ac.uk/europepmc/webservices/rest/${hit.pmcid}/fullTextXML`);
        const body = xml.match(/<body[\s\S]*<\/body>/i)?.[0] ?? xml;
        const t = enough(stripXml(body));
        if (t) {
          return { text: t, source: "open-access full text", link: `https://pmc.ncbi.nlm.nih.gov/articles/${hit.pmcid}/`,
            figures: jatsFigures(xml, (fig) => pmcImage(fig.body)), license: jatsLicense(xml), sections: jatsSections(xml) };
        }
      }
    }
  } catch (e) { console.warn(`full text: ${e.message}`); }
  return null;
}

/** "Shah et al., medRxiv 2026": who to credit under a figure. */
function creditLine(p, license) {
  const first = String(p.authors?.[0] ?? "").split(",")[0].trim().split(" ").at(p.authors?.[0]?.includes(",") ? 0 : -1);
  const who = first ? `${first}${(p.authorCount ?? p.authors?.length ?? 0) > 1 ? " et al." : ""}` : "The authors";
  return `${who}, ${p.venue ?? "the paper"} ${(p.date ?? "").slice(0, 4)}${license?.name ? `, ${license.name}` : ""}`.replace(/ ,/g, ",").trim();
}

/**
 * The key figure of a paper from its structured full text: the one the summary named (`wanted`),
 * else a sensible default (see chooseFigure). Null when the full text has no figures (PDFs, paywalls).
 */
export function keyFigure(p, ft, wanted = null) {
  if (!ft?.figures?.length) return null;
  const fig = chooseFigure(ft.figures, wanted?.label ?? null);
  if (!fig) return null;
  return figureRecord(fig, {
    source: ft.source.replace(/ full text.*$/, "").replace(/^open-access$/, "Europe PMC"), license: ft.license ?? null,
    link: ft.link ?? (p.doi ? `https://doi.org/${p.doi}` : p.url), credit: creditLine(p, ft.license),
    why: wanted?.label === fig.label ? wanted.why ?? null : null,
  });
}

/**
 * How the writers set math and code (lessons, quizzes, summaries). The app draws $…$ and $$…$$ with
 * KaTeX by pandoc's rules (js/math.js), so no space just inside the dollars, and no $ for money.
 */
export const MATH_RULES = `Math: write every formula, variable, symbol and number with an exponent or unit in LaTeX between dollar signs, with no space just inside them: $k_B T$, $1.38 \\times 10^{-23}\\text{ J/K}$, $37^\\circ\\text{C}$, $\\Delta G < 0$. Put a long or central equation on its own line between double dollar signs: $$\\mathcal{L} = -\\sum_i y_i \\log p_i$$. Write money as "USD 5", never with a dollar sign. Use \`backticks\` only for code, gene and protein names, and identifiers (\`TP53\`, \`scanpy.pp.normalize_total\`), never for math. In the JSON, escape every backslash (write \\\\frac, \\\\Delta).`;

/** Main figures for the prompt, so the summary can name the key one: "Figure 2: Model design and performance". */
const figureList = (ft) => (ft?.figures ?? []).filter((f) => !/^Figure S/.test(f.label)).slice(0, 8)
  .map((f) => `${f.label}: ${(f.title || f.caption).slice(0, 140)}`).join("\n");

/** What the summary request asks for: the six core fields, then the evidence, concepts and key figure. */
export function summaryPrompt(p, ft) {
  const figs = figureList(ft);
  return `Summarize this paper for a researcher who works on AI for transcriptomics and multiomics, so they can understand it and judge how much to trust it without reading it. Be concrete: name the model/method, data, scale, and the main numbers. Plain language, no hype. About 400-550 words in total.

Title: ${p.title}
Venue: ${p.venue}${p.classic ? ` (${p.year}, ${p.citations} citations)` : ""}
Abstract: ${p.abstract}
${figs ? `\nFigures:\n${figs}\n` : ""}
Full text (may be truncated):
${trimForSummary(ft.text)}

${MATH_RULES}

Reply with JSON only, no other text. Where the text says where a number comes from, cite it in parentheses, like (Fig. 3) or (Table 2). Use null for an evidence field the paper doesn't report; never guess.
{"tldr": "<one sentence>", "background": "<2 sentences: the problem and why it is hard>", "approach": "<2-4 sentences: what they built or did>", "findings": ["<3-5 key results, each one sentence, with numbers where given>"], "why": "<2 sentences: why it matters for the field / for this reader>", "limitations": "<1-2 sentences: caveats or open questions>",
 "result": "<the single strongest result, one sentence with its number>",
 "evidence": {"data": "<data used and its scale: datasets, samples, cells, species>", "comparator": "<what it was compared against>", "validation": "<how it was validated: split design, held-out or external data, experiments>", "metric": "<the main metric and its value>", "implication": "<what a practitioner could do differently because of this>", "limitation": "<the largest limitation of the evidence>"},
 "concepts": [{"term": "<a concept a computational reader needs to follow this paper>", "definition": "<1-2 plain sentences>"}, <2 items>],
 "keyFigure": ${figs ? `{"label": "<the figure above that shows the main result, e.g. Figure 2>", "why": "<one sentence: what to look at in it>"}` : "null"}}`;
}

/**
 * Structured AI summary from the paper's open full text (an abstract summary adds nothing), one
 * request. Returns { status: "ok", summary, figure } or { status: "nofulltext" | "nokey" | "failed",
 * error? }, so the page can say why a paper has no summary. Pass `ft` when the full text is already known.
 */
export async function summarize(p, ft = undefined) {
  if (!aiKey()) return { status: "nokey", error: `no ${AI_KEY_NAME} secret` };
  if (ft === undefined) ft = await fullText(p);
  if (!ft || ft.text.length < MIN_TEXT) { console.log(`no open full text: ${p.title.slice(0, 70)}`); return { status: "nofulltext" }; }
  const prompt = summaryPrompt(p, ft);
  const errors = [];
  for (const model of SUMMARY_MODELS) {
    try {
      const { text, usage } = await chat(model, [{ role: "user", content: prompt }]);
      const out = normalizeSummary(tidyAll(parseJSON(text)));
      if (!out) throw new Error("incomplete summary (a field was missing)");
      console.log(`summary: ${model} from ${ft.source} (${usage?.total_tokens ?? "?"} tokens)`);
      const { keyFigure: wanted, ...rest } = out;
      return { status: "ok", summary: { ...rest, v: 2, source: ft.source, model, chars: ft.text.length }, figure: keyFigure(p, ft, wanted) };
    } catch (e) { errors.push(`${model}: ${e.message}`); console.warn(`summary ${model}: ${e.message}`); }
  }
  return { status: "failed", error: errors.join("; ") };
}
