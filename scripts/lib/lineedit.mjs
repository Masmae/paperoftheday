// The line edit: the writer improves a checked lesson's prose, and only its prose. Two checks keep
// the science as it was: a mechanical one (numbers, formulas, code and gene names, cited studies must
// be the same set before and after), then the checker compares each changed piece with the original.
// A piece that fails either keeps its old text.
import { GUIDE } from "./style.mjs";
import { applyPatches } from "./checker.mjs";

/** The pieces a line edit may change: [[label, text]]. */
export const prose = (C) => [["hook", C.hook],
  ...C.sections.flatMap((s, i) => s.blocks.flatMap((b, j) => (b.type === "text" ? [[`sections[${i}].blocks[${j}]`, b.text]] : []))),
  ["models.process", C.models.process], ["models.design", C.models.design]];

const set = (xs) => [...new Set(xs)].sort();
/** What must survive an edit word for word: formulas, `code` and names in it, numbers, cited years. */
export function fixedParts(text) {
  const math = [...text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)].map((m) => (m[1] ?? m[2]).replace(/\s+/g, ""));
  const rest = text.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, " ");
  return { math: set(math), code: set([...rest.matchAll(/`([^`]+)`/g)].map((m) => m[1])), numbers: set([...rest.replace(/`[^`]+`/g, " ").matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0].replace(/,(?=\d{3})/g, ""))) };
}
/** Null when `after` keeps every fixed part of `before` and adds none, else what differs. */
export function lostParts(before, after) {
  const a = fixedParts(before), b = fixedParts(after), out = [];
  for (const k of Object.keys(a)) {
    const gone = a[k].filter((x) => !b[k].includes(x)), extra = b[k].filter((x) => !a[k].includes(x));
    if (gone.length) out.push(`${k} missing: ${gone.join(", ")}`);
    if (extra.length) out.push(`${k} added: ${extra.join(", ")}`);
  }
  return out.length ? out.join("; ") : null;
}

export const editPrompt = (C, prefs = "") => `You are the line editor of a book that explains biology and machine learning to researchers. The chapter "${C.title}" below has passed its scientific review. Make its prose better to read. Do not touch its science.

${GUIDE}
${prefs ? `\n${prefs}\n` : ""}
WHAT MUST NOT CHANGE
Every claim, its strength and its scope; every hedge that carries uncertainty; every number, unit, formula, gene name and piece of \`code\`; which study found what, in which organism. Add no fact, example or comparison that isn't there. Keep all formulas and code exactly as written. Keep about the same length (at most 5% longer in all), the same order of topics, and the blank lines around displayed formulas.

HOW TO WORK
Read the whole chapter first. Rewrite the passages that make a reader stumble: clipped notes, chains of dashes and semicolons, several new terms at once, sentences that end on something unimportant, run-ups and morals. Leave a passage that already reads well alone.

THE CHAPTER'S PROSE (each piece under its label; questions, tables and experiment boxes sit between the pieces and are not shown):

${prose(C).map(([p, t]) => `[${p}]\n${t}`).join("\n\n")}

Reply with JSON only: {"changes": [{"where": "<label>", "value": "<the piece's complete new text>"}, … only the pieces you changed]}`;

export const comparePrompt = (C, pairs) => `A chapter ("${C.title}") passed its scientific review; then a line editor changed its wording. For each piece, compare BEFORE and AFTER and report only a change of MEANING: a claim added, dropped, reversed, or made stronger, weaker, broader or narrower; a cause that was a correlation; a hedge lost; a finding given to another study or organism; an explanation that is no longer correct. Different wording for the same meaning is fine.

${pairs.map((x) => `[${x.where}]\nBEFORE:\n${x.before}\nAFTER:\n${x.after}`).join("\n\n---\n\n")}

Reply with JSON only: {"changed": [{"where": "<label>", "problem": "<what changed in meaning, quoting both>"}, …], "checked": <number of pieces compared>}`;

/**
 * Edits `C` (a lesson's content). `write(prompt)` and `check(prompt)` ask the writer and the checker
 * for JSON. Returns { C, report: { changed, kept: [{ where, why }] } }.
 */
export async function lineEdit(C, { write, check, prefs }) {
  const old = new Map(prose(C));
  const r = await write(editPrompt(C, prefs));
  const kept = [], pairs = [];
  for (const { where, value } of r.out.changes ?? []) {
    const before = old.get(where);
    if (before == null || typeof value !== "string" || value.trim() === before.trim()) continue;
    const lost = lostParts(before, value);
    if (lost) kept.push({ where, why: lost }); else pairs.push({ where, before, after: value });
  }
  if (!pairs.length) return { C, report: { changed: 0, kept } };
  const v = await check(comparePrompt(C, pairs));
  if (v.out.checked !== pairs.length) throw new Error(`the comparison covered ${v.out.checked} of ${pairs.length} edited pieces`);
  const bad = new Map((v.out.changed ?? []).map((x) => [String(x.where).replace(/^\[(.*)\]$/, "$1"), x.problem]));
  if ([...bad.keys()].some((k) => !pairs.some((x) => x.where === k))) throw new Error("the comparison named a piece that wasn't edited");
  for (const [where, why] of bad) kept.push({ where, why: String(why).slice(0, 300) });
  const good = pairs.filter((x) => !bad.has(x.where));
  return { C: applyPatches(C, good.map((x) => ({ where: x.where, value: x.after }))).C, report: { changed: good.length, kept } };
}
