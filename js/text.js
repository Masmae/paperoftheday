// Text helpers with no DOM, shared by the app and the tests (npm test).

// Words that end in a period without ending the sentence: "vs. 0.85", "(Fig. 2)", "et al. report".
const ABBREV = /(?:^|[\s(\[])(?:vs|cf|ca|approx|al|etc|e\.g|i\.e|viz|Fig|Figs|Eq|Eqs|Ref|Refs|Tab|Suppl|Sec|Ch|No|Nos|Vol|pp|Dr|Mr|Mrs|Ms|Prof|St|Inc|Ltd|Jr|Sr|resp|var|spp|sp|Mt|Corp|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.$/i;
const MAX = 220;      // longer utterances get cut off on iOS

/**
 * Splits text into sentences for text-to-speech: only at . ! ? followed by a space and a capital,
 * never inside numbers ("0.92"), after abbreviations ("vs.", "Fig.", "et al.") or initials ("J. Smith").
 * Very long sentences are split again at a comma or semicolon.
 */
export function splitSentences(text) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  const out = [];
  const end = /[.!?…]+["'”’)\]]*(?= )/g;
  let start = 0;
  for (let m; (m = end.exec(s)); ) {
    const stop = m.index + m[0].length;
    const head = s.slice(start, stop);
    const next = s[stop + 1] ?? "";
    if (!/[A-Z0-9"“‘'(\[]/.test(next) || /^\d/.test(next) && /\d\.$/.test(head)) continue;   // "… e.g. the", "Fig. 2"
    if (ABBREV.test(head) || /(?:^|[\s(])[A-Z]\.$/.test(head)) continue;
    out.push(head.trim());
    start = stop + 1;
  }
  if (start < s.length) out.push(s.slice(start).trim());
  return out.flatMap(shorten).filter(Boolean);
}

function shorten(sentence) {
  const parts = [];
  let rest = sentence;
  while (rest.length > MAX) {
    const cut = Math.max(rest.lastIndexOf("; ", MAX), rest.lastIndexOf(", ", MAX));
    const at = cut > 60 ? cut + 1 : rest.lastIndexOf(" ", MAX);
    if (at <= 0) break;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  parts.push(rest);
  return parts;
}

/** About how many minutes a text takes to read (230 words a minute), at least 1. */
export const readingMinutes = (text) => Math.max(1, Math.round(String(text ?? "").split(/\s+/).filter(Boolean).length / 230));

/** The text of an AI summary, in reading order (for reading time and Listen). */
export const summaryParts = (sm) => (sm ? [sm.tldr, sm.result, sm.background, sm.approach, ...(sm.findings ?? []), sm.why, sm.limitations,
  ...Object.values(sm.evidence ?? {})].filter((x) => typeof x === "string" && x) : []);

/**
 * How long a paper's page takes to read: the AI summary when there is one, else the abstract.
 * Never the full paper. Returns { minutes, of: "summary" | "abstract" } or null with neither.
 */
export function readingEstimate(p) {
  const parts = summaryParts(p?.summary);
  if (parts.length) return { minutes: readingMinutes(parts.join(" ")), of: "summary" };
  return p?.abstract ? { minutes: readingMinutes(p.abstract), of: "abstract" } : null;
}
