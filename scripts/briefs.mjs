// Briefs for the syllabus's lessons (learn/briefs/<id>.json): what each lesson must teach, built from
// the lesson's focus in learn/curriculum.json. Flash-Lite drafts them in batches; every reference it
// proposes is then checked deterministically (lib/verify.mjs: Crossref for DOIs, the arXiv API, a
// Crossref title search as a rescue) and only verified works are kept, added to learn/sources.json.
//
//   node scripts/briefs.mjs [--count 30] [--only bio-012,ml-034] [--batch 3] [--redo]
//   (lessons.mjs also calls writeBriefs for a lesson that has none.)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { ask } from "./lib/ask.mjs";
import { provider } from "./lib/provider.mjs";
import { evidenceFor } from "./lib/evidence.mjs";
import { counterCheck } from "./lib/counter.mjs";
import { openLedger, Budget } from "./lib/ledger.mjs";
import { verifyRef, addToCatalog } from "./lib/verify.mjs";
import { LEARNER, BIO_DEPTH, ML_DEPTH, bookLine } from "./lib/guide.mjs";
import { withExtras, lessonMap, writingOrder } from "../js/curriculum.js";

const ROOT = new URL("../", import.meta.url);
const P = (p) => new URL(p, ROOT);
const readJSON = (p, d = undefined) => { try { return JSON.parse(readFileSync(P(p), "utf8")); } catch (e) { if (d !== undefined) return d; throw e; } };
const writeJSON = (p, v) => { mkdirSync(new URL(".", P(p)), { recursive: true }); writeFileSync(P(p), JSON.stringify(v, null, 1) + "\n"); };

export const curriculum = () => withExtras(readJSON("learn/curriculum.json"), readJSON("data/learn/extras.json", null));
export const briefPath = (id) => `learn/briefs/${id}.json`;

const briefPrompt = (lessons) => `You are preparing teaching briefs for lessons of a two-track course (Biology; AI). A separate writer turns each brief into a chapter, so the brief must be scientifically precise and complete. Be concrete and correct; when unsure, leave it out.

${LEARNER}

${lessons.some((l) => l.track === "bio") ? BIO_DEPTH : ""}

${lessons.some((l) => l.track === "ml") ? ML_DEPTH : ""}

LESSONS:
${lessons.map((l) => `- ${l.id} (${l.track === "bio" ? "Biology" : "AI"}; unit "${l.unit.title}"): ${l.title}
  FOCUS (the lesson's core, from the learner's own syllabus): ${l.focus}
  ${(l.books ?? l.unit.books)?.length ? `TEXTBOOK CHAPTERS ON THE SAME TOPICS (for scope only): ${bookLine(l.books ?? l.unit.books)}` : ""}`).join("\n")}

For EACH lesson write:
- keyPoints: 8–12 precise statements the lesson must teach, in teaching order: mechanism and intuition first, then precise detail, quantities with units and context, and (AI) the key definitions, theorems with assumptions, and the derivation steps.
- outline: 4–6 lines, the coverage in teaching order, each building on the last, from a concrete puzzle to what it means for models.
- example: the ONE concrete example (a gene, a cell, an experiment, a dataset) that the whole lesson follows, and how it serves each step.
- misconceptions: 3–5 errors a smart newcomer makes about this topic.
- derivation: (AI lessons, and quantitative biology) the one derivation or quantitative model the lesson should work through, step by step in words and formulas; else "".
- landmarks: 1–3 decisive experiments or papers, each {"title": exact paper title, "firstAuthor": family name, "year": year, "doi": DOI if you know it exactly, "arxiv": arXiv id if it is an arXiv paper, "design": what was done, "result": what was found (with numbers only if certain), "logic": why it settled the question and what alternatives it ruled out}.
- reviews: 1–3 authoritative reviews or textbook-level papers {"title","firstAuthor","year","doi"?,"arxiv"?,"covers": what it supports}.
- frontier: 1–3 current research papers (preferably 2019 or later) {"title","firstAuthor","year","doi"?,"arxiv"?,"covers"}.
- modelAngle: {"process": the data-generating process: what is measured where, with what noise and bias (Biology) / where this shows up in biological data (AI); "biases": inductive biases or assumptions a model should encode; "tools": named current tools or models and exactly where they break; "design": concrete guidance for designing a model or tool}.
- ideaSeeds: 2–3 concrete research ideas {"idea": what to build or test, "test": what data or experiment would show whether it works}.
- cautions: 2–5 things the writer must not overstate or get wrong.

References must be real papers you are confident exist: prefer the classic, highly cited original papers and major reviews you know best, and give each title exactly as published (the check compares titles word by word against Crossref and arXiv, and anything that doesn't match is discarded, so a paraphrased title loses the reference). Do not invent DOIs: omit a DOI rather than guess it.

Reply with JSON only: {"briefs": [{"id": "<lesson id>", "keyPoints": [...], "outline": [...], "example": "...", "misconceptions": [...], "derivation": "...", "landmarks": [...], "reviews": [...], "frontier": [...], "modelAngle": {...}, "ideaSeeds": [...], "cautions": [...]}]}`;

/** Checks every reference of a drafted brief; returns the brief to save (verified sources only). */
async function finishBrief(l, b, catalog, model) {
  const packet = [], dropped = [];
  for (const [role, list] of [["landmark", b.landmarks], ["review", b.reviews], ["frontier", b.frontier]]) {
    for (const ref of list ?? []) {
      const v = await verifyRef(ref);
      if (!v) { dropped.push(`${ref.firstAuthor ?? "?"} ${ref.year ?? ""}: ${ref.title}`); continue; }
      const id = addToCatalog(catalog, v);
      if (packet.some((p) => p.source === id)) continue;
      const facts = role === "landmark" ? [ref.design, ref.result, ref.logic].filter(Boolean).map((x) => String(x).trim()) : [String(ref.covers ?? "").trim()].filter(Boolean);
      packet.push({ source: id, role, facts });
    }
  }
  return {
    id: l.id, track: l.track, unit: l.unit.id, title: l.title, focus: l.focus, books: l.books ?? l.unit.books ?? [],
    keyPoints: b.keyPoints ?? [], ...(b.outline?.length ? { outline: b.outline.map(String) } : {}), ...(b.example ? { example: String(b.example) } : {}), misconceptions: b.misconceptions ?? [], derivation: b.derivation ?? "",
    modelAngle: b.modelAngle ?? {}, ideaSeeds: b.ideaSeeds ?? [], cautions: b.cautions ?? [],
    packet, dropped, meta: { at: new Date().toISOString().slice(0, 10), model, verified: packet.length },
  };
}

/**
 * Writes briefs for `ids` in batches; returns the ids written. Uses the ledger already opened by the
 * caller. Each brief is searched for counter-evidence and corrected before it is saved (lib/counter.mjs).
 */
export async function writeBriefs(ids, { batch = 3 } = {}) {
  const specs = lessonMap(curriculum());
  const catalogFile = readJSON("learn/sources.json");
  const catalog = new Map(catalogFile.sources.map((s) => [s.id, s]));
  const done = [];
  const { writers, checkers } = provider();
  const save = () => writeJSON("learn/sources.json", { ...catalogFile, sources: [...catalog.values()] });
  for (let i = 0; i < ids.length; i += batch) {
    const lessons = ids.slice(i, i + batch).map((id) => specs.get(id)).filter(Boolean);
    if (!lessons.length) continue;
    const r = await ask(`briefs ${lessons.map((l) => l.id).join(",")}`, briefPrompt(lessons), writers, { maxTokens: 40000, effort: "high", session: `paperoftheday-briefs-${lessons.map((l) => l.id).join("-")}` });
    for (const l of lessons) {
      const b = (r.out.briefs ?? []).find((x) => x.id === l.id);
      if (!b?.keyPoints?.length) { console.warn(`  ${l.id}: no brief in the answer`); continue; }
      const brief = await finishBrief(l, b, catalog, r.model);
      if (brief.packet.length < 2) { console.warn(`  ${l.id}: only ${brief.packet.length} references could be verified; no brief`); continue; }
      const evidence = await evidenceFor(brief.packet.map((p) => p.source), catalog);
      const c = await counterCheck(brief, { evidence: evidence.text, catalog, ask: (label, prompt) => ask(`${l.id} ${label}`, prompt, checkers, { maxTokens: 24000, effort: "high", session: `paperoftheday-lesson-${l.id}` }) });
      console.log(`  ${l.id}: counter-evidence: ${c.queries} searches, ${c.abstracts} abstracts, ${c.changed.length} of ${c.claims} claims corrected, ${c.added.length} sources added`);
      for (const x of c.changed) console.log(`    [${x.verdict}] ${x.claim}: ${String(x.why).slice(0, 240)}`);
      writeJSON(briefPath(l.id), brief);
      save();
      done.push(l.id);
      console.log(`  ${l.id}: brief with ${brief.meta.verified} verified references${brief.dropped.length ? `, ${brief.dropped.length} dropped (${brief.dropped.join("; ").slice(0, 200)})` : ""}`);
    }
  }
  return done;
}

// ---------------------------------------------------------------- command line
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const arg = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
  const only = (arg("--only", "") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const count = Number(arg("--count", "30")) || 30;
  const redo = args.includes("--redo");
  const ledger = openLedger("briefs");
  const ids = only.length ? only : writingOrder(curriculum(), readJSON("learn/order.json", { ids: [] }).ids).filter((id) => redo || !existsSync(P(briefPath(id)))).slice(0, count);
  console.log(`briefs: ${ids.length} to write`);
  try { await writeBriefs(ids.filter((id) => redo || only.length || !existsSync(P(briefPath(id)))), { batch: Number(arg("--batch", "3")) || 3 }); }
  catch (e) { if (e instanceof Budget) console.log(`stopping: ${e.message}`); else throw e; }
  finally { console.log(ledger.report()); }
}
