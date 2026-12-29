// Writes the lessons of the syllabus (learn/curriculum.json) as short chapters (js/schema.js,
// validateChapter), in resumable stages saved to data/lessons/work/<id>.json. Writer and checker are
// different models (lib/provider.mjs: GLM 5.3 and Kimi K3.1 Pro on OpenCode Go, or Gemini's).
//
//   brief      learn/briefs/<id>.json: key points, one example, verified sources (briefs.mjs), then a
//              search of the literature for evidence against its claims (lib/counter.mjs)
//   draft      the chapter, to the writing guide (lib/style.mjs) and the reader's feedback so far
//   assess     recap, quiz and spaced-review prompts, written independently
//   critique   the science check (lib/checker.mjs): every claim listed and tested against what the
//              sources really say (lib/evidence.mjs)
//   repair     fixes the check's issues and any failed format checks (repair2)
//   recheck    the whole check again after any repair; one more repair and check (repair3, recheck2)
//   edit       a line edit of the prose; a piece whose meaning changed keeps its old text (lib/lineedit.mjs)
//
// Published only when the last full check has no critical or major issue and the format is valid;
// otherwise held, never published unchecked. A run stops before the provider's limits (lib/pace.mjs)
// or its time is up, keeps its work, and a later run resumes.
//
//   node scripts/lessons.mjs --only bio-012,ml-034 [--redo draft|assess|critique|edit] [--count 8]
//   node scripts/lessons.mjs --daily               at most one lesson, if today's pace allows it (exit 10: more to do)
//   node scripts/lessons.mjs --revise bio-049      line-edit and recheck published lessons
//   node scripts/lessons.mjs --outline bio-u03     propose three advanced lessons for a unit (data/learn/proposals/)
//   node scripts/lessons.mjs --reindex             rebuild data/lessons/index.json, items.json, glossary.json
//   node scripts/lessons.mjs --print-prompt <id>   show a lesson's draft prompt
//   --dry-run prints the plan.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { redact, Refused } from "./lib/papers.mjs";
import { openLedger, Budget } from "./lib/ledger.mjs";
import { ask } from "./lib/ask.mjs";
import { LEARNER, BIO_DEPTH, ML_DEPTH, MATH, bookLine } from "./lib/guide.mjs";
import { checkScience, applyPatches } from "./lib/checker.mjs";
import { provider } from "./lib/provider.mjs";
import { planDay, SPARE } from "./lib/pace.mjs";
import { GUIDE } from "./lib/style.mjs";
import { lineEdit } from "./lib/lineedit.mjs";
import { readFeedback, preferences, reported } from "./lib/feedback.mjs";
import { evidenceFor } from "./lib/evidence.mjs";
import { writeBriefs, briefPath, curriculum as loadCurriculum } from "./briefs.mjs";
import { validateChapter, validateLesson, validateReference, validateClub, chapterMinutes, setSourceIds, KINDS } from "../js/schema.js";
import { lessonMap, writingOrder, unitOf } from "../js/curriculum.js";

const ROOT = new URL("../", import.meta.url);
const P = (p) => new URL(p, ROOT);
const readJSON = (p, d = undefined) => { try { return JSON.parse(readFileSync(P(p), "utf8")); } catch (e) { if (d !== undefined) return d; throw e; } };
const writeJSON = (p, v) => { mkdirSync(new URL(".", P(p)), { recursive: true }); writeFileSync(P(p), JSON.stringify(v, null, 1) + "\n"); };
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 12);
const today = () => new Date().toISOString().slice(0, 10);

const args = process.argv.slice(2);
const arg = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const COUNT = Math.max(1, parseInt(arg("--count", "8"), 10) || 8);
const ONLY = (arg("--only", "") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const REDO = arg("--redo", null);
const DRY = args.includes("--dry-run");

const PROVIDER = provider();
const WRITERS = PROVIDER.writers, CHECKERS = PROVIDER.checkers;
// No new stage starts after this many minutes, so the run's work is committed before the job's own limit.
const STOP_AT = Date.now() + Number(process.env.WRITE_MINUTES || 280) * 60_000;
const MAX_ATTEMPTS = 3;

const cur = loadCurriculum();
const specs = lessonMap(cur);
const catalog = () => new Map(readJSON("learn/sources.json").sources.map((s) => [s.id, s]));
let CATALOG = catalog();
setSourceIds(CATALOG.keys());
const brief = (id) => readJSON(briefPath(id), null);
const feedback = readFeedback(readJSON("data/learn/feedback.json", null));
const PREFS = preferences(feedback);

// ---------------------------------------------------------------- indexes (no AI)

/** Rebuilds data/lessons/index.json, items.json (review prompts by key) and glossary.json from the published files. */
export function reindex() {
  CATALOG = catalog();
  setSourceIds(CATALOG.keys());
  const index = { updated: new Date().toISOString(), lessons: {}, methods: {}, references: {}, clubs: {} };
  const items = {};
  const glossary = new Map();
  const addTerm = (g, from) => {
    if (!g?.term || !g?.definition) return;
    const key = g.term.trim().toLowerCase();
    const c = glossary.get(key) ?? { term: g.term.trim(), definition: g.definition.trim(), from: [] };
    if (!c.from.some((f) => f.id === from.id)) c.from.push(from);
    glossary.set(key, c);
  };
  const list = (dir, re) => { try { return readdirSync(P(dir)).filter((f) => re.test(f)).sort(); } catch { return []; } };
  for (const f of list("data/lessons/", /^(bio|ml)-.+\.json$/)) {
    const C = readJSON(`data/lessons/${f}`);
    const v = validateChapter(C, { curriculum: cur, sources: CATALOG });
    if (v.errors.length) { console.warn(`index: ${f} doesn't validate (${v.errors[0]}); left out`); continue; }
    index.lessons[C.id] = { version: C.version, title: C.title, track: C.track, unit: C.unit, minutes: C.minutes, created: C.meta?.created ?? null };
    items[C.id] = C.reviewItems.map((it) => ({ ...it, lesson: C.id }));
    for (const g of C.glossary) addTerm(g, { kind: "lesson", id: C.id, title: C.title });
  }
  for (const f of list("data/methods/", /^u\d{2}-\d{2}\.json$/)) {
    const L = readJSON(`data/methods/${f}`);
    if (validateLesson(L).errors.length) { console.warn(`index: methods ${f} doesn't validate; left out`); continue; }
    index.methods[L.id] = { title: L.title, minutes: L.minutes };
    for (const it of L.reviewItems) (items[it.skill] ??= []).push({ ...it, lesson: L.id });
    for (const g of L.glossary) addTerm(g, { kind: "methods", id: L.id, title: L.title });
  }
  for (const f of list("data/reference/", /^ref-.+\.json$/)) {
    const R = readJSON(`data/reference/${f}`);
    if (validateReference(R).errors.length) continue;
    index.references[R.id] = { title: R.title, from: R.from };
    for (const g of R.glossary) addTerm(g, { kind: "reference", id: R.id, title: R.title });
  }
  for (const f of list("data/club/", /^\d{4}-\d{2}-\d{2}\.json$/)) {
    const C = readJSON(`data/club/${f}`);
    if (validateClub(C).errors.length) continue;
    index.clubs[C.id] = { date: C.date, title: C.paper.title, paperHref: C.paperHref };
  }
  writeJSON("data/lessons/index.json", index);
  writeJSON("data/lessons/items.json", { updated: index.updated, items });
  writeJSON("data/lessons/glossary.json", { updated: index.updated, terms: [...glossary.values()].sort((a, b) => a.term.localeCompare(b.term)) });
  console.log(`index: ${Object.keys(index.lessons).length} lessons, ${Object.keys(index.methods).length} Methods notes, ${glossary.size} glossary terms`);
}

if (args.includes("--reindex")) { reindex(); process.exit(0); }

// ---------------------------------------------------------------- prompts

const specText = (spec) => {
  const u = spec.unit, t = spec.track;
  const i = u.lessons.findIndex((l) => l.id === spec.id);
  const before = u.lessons.slice(Math.max(0, i - 2), i).map((l) => l.title), after = u.lessons.slice(i + 1, i + 3).map((l) => l.title);
  return `TRACK: ${t === "bio" ? "Biology" : "AI"} · UNIT: ${u.title}
LESSON ${spec.id}: ${spec.title}${spec.extra ? " (an advanced lesson the learner added to this unit)" : ""}
FOCUS (from the learner's own syllabus; this is the lesson's core): ${spec.focus}
${(spec.books ?? u.books)?.length ? `TEXTBOOK CHAPTERS ON THE SAME TOPICS (for scope only; the app points the reader to them; never quote, paraphrase or cite them): ${bookLine(spec.books ?? u.books)}` : ""}
NEIGHBOURS IN THE UNIT (don't re-teach them; refer to them in a phrase if needed): before: ${before.join("; ") || "none"}; after: ${after.join("; ") || "none"}`;
};

const briefText = (b) => b ? `BRIEF (the content to teach; all key points must be covered accurately)
KEY POINTS:
${b.keyPoints.map((x) => `- ${x}`).join("\n")}
MISCONCEPTIONS (target them with the checks):
${b.misconceptions.map((x) => `- ${x}`).join("\n")}
${b.outline ? `COVERAGE, in order:\n${b.outline.map((x) => `- ${x}`).join("\n")}` : ""}
${b.example ? `THE ONE CONCRETE EXAMPLE to carry through the whole lesson: ${b.example}` : ""}
${b.derivation ? `DERIVATION / QUANTITATIVE MODEL to work through: ${b.derivation}` : ""}
MODEL ANGLE (starting points; improve and correct them): ${JSON.stringify(b.modelAngle)}
IDEA SEEDS (starting points; sharpen them): ${JSON.stringify(b.ideaSeeds)}
CAUTIONS:
${b.cautions.map((x) => `- ${x}`).join("\n")}` : "BRIEF: none. Work from the focus and well-established knowledge only; be conservative.";

const sourcesText = (b, evidence = "") => {
  const ids = (b?.packet ?? []).map((p) => p.source).filter((id) => CATALOG.has(id));
  return `SOURCES (verified; cite only these, by id, in "sources" and in experiment.source; say what each supports in its locator)
${(b?.packet ?? []).filter((p) => CATALOG.has(p.source)).map((p) => `- ${p.source} [${p.role}]: ${CATALOG.get(p.source).title}${p.facts?.length ? `\n    supports: ${p.facts.join(" ")}` : ""}`).join("\n") || "- none"}
${ids.length ? "" : "With no sources, cite nothing and keep claims to textbook knowledge."}${evidence ? `

WHAT THE SOURCES SAY (their abstracts, or open full text). Say nothing about a study that isn't backed here. Explain in your own words; never copy sentences:

${evidence}` : ""}`;
};

const RULES = `FORMAT AND ACCURACY RULES
- A short chapter, 8–15 minutes: 1,300–2,100 words of narrative (hook, text, experiment) plus the models and ideas sections; never more than 3,300 words in all. 3–5 sections, each a real stretch of argument; a heading is a phrase that says what the section shows. Bullets only for parallel items.
- Every technical term defined in the text is also in the glossary.
- Exactly one defensible answer per question. Distractors are real misconceptions a smart person could hold, never absurd. Every choice of a question has about the same length, specificity and hedging (a program rejects a question whose right answer is 15% longer than every other choice). Feedback for EVERY choice names the specific reasoning behind it.
- Attribute to a study only what its source entry says, in its strength ("found", "in their data"). Hedge what is empirical or debated; "proves", "always", "never" are almost never right. No unsupported causal claims; give numbers with their context.
- Never write a source id (like raj2006) in any text: name studies in words ("Raj et al. 2006"); ids go only in "sources" and experiment.source.
- Never invent references, numbers, datasets or tool behaviour. If you are not sure a tool does something, don't say it does.
- Tables and bars are "illustrative": true, or quote numbers from one of the sources with "sourceId".
${MATH}`;

const FORMAT = `REPLY FORMAT (JSON only):
{"question": "<the lesson's central question, one sentence>",
 "hook": "<60–160 words: a striking phenomenon or capability that makes the question urgent>",
 "sections": [ 3–5 sections, each {"heading": "<a phrase, not a label>", "blocks": [ blocks in order ]} ],
 "models": {"process": "<…>", "biases": [{"name": "<short>", "why": "<1–3 sentences>"}, 2–5], "tools": [{"name": "<named tool or model>", "how": "<how it handles this>", "breaks": "<where and why it fails>"}, 2–4], "design": "<concrete guidance>"},
 "ideas": [{"title": "<short>", "idea": "<what to build or test>", "test": "<what data or experiment would show whether it works, and the comparison or baseline>", "risk": "<why it might fail>"}, 2–3],
 "glossary": [{"term": "…", "definition": "<1–2 plain sentences>"}, 4–10],
 "sources": [{"id": "<source id>", "locator": "<what it supports here, a few words>", "role": "landmark|review|frontier|textbook|resource"}, …]}
BLOCKS:
- {"type": "text", "text": "<paragraphs separated by blank lines; **bold**, *italic*, \`code\`, $math$, $$display$$; no headings>"}
- {"type": "experiment", "title": "<the experiment, with authors and year in words>", "source": "<source id>", "question": "<what it asked>", "design": "<what was done, concretely>", "result": "<what was seen>", "logic": "<why that settles it, what alternatives it ruled out, what it left open>"} — at least one in the lesson: the landmark experiment or paper.
- {"type": "check", "kind": "predict" (before the explanation: the learner commits to a prediction) | "concept" (after: apply the idea), "prompt": "…", "choices": ["…", 3–4], "answer": <index>, "feedbackByChoice": ["…", one per choice], "misconception": "<what it targets>"} — exactly 2–3 in the whole lesson, inside the narrative.
- {"type": "diagram", "template": "flow", "data": {"steps": [{"label": "<2–4 words>", "detail": "<one sentence>"}, 2–6]}, "caption": "…", "alt": "<text alternative>"} — a process or causal chain; or "table" ({"columns": [...], "rows": [[...]], "illustrative": true}); or "bars" ({"unit", "categories", "series": [{"label", "values"}], "illustrative": true}). Optional, at most 2.
- {"type": "code", "language": "python", "source": "<≤20 lines>", "explain": ["…"], "note": "<what it shows and assumes>"} — only when code truly clarifies (rare; never in biology narrative).`;

const modelsBrief = (t) => t === "bio"
  ? `"WHAT THIS MEANS FOR MODELS" (models): this is the heart for this learner, and it must be specific to this biology, not generic ML advice. process: the data-generating process: which molecules or cells are measured, by which assays, where noise and bias enter (sampling, capture, batch, cell composition, timing), and what is invisible to measurement. biases: assumptions or inductive biases a model of this biology should encode (and why). tools: named current tools or model families that handle this, how, and precisely where they break. design: what you would do differently if building a model or tool for this.`
  : `"USING THIS IN A BIOLOGICAL MODEL" (models): process: where this method or theory meets biological data (which data, which structure or pathology of the data makes it matter). biases: assumptions the method makes and what they mean for biological data. tools: named biological models or tools that use it, how, and where they break. design: concrete guidance for designing a biological model with it, including what to measure to know it helps.`;

const draftPrompt = (spec, b, evidence) => `You are writing one lesson of a premium course for a researcher who builds AI models for biology. Write it as the best textbook author in the field would: rigorous, clear, beautifully explained.

${LEARNER}

${spec.track === "bio" ? BIO_DEPTH : ML_DEPTH}

${specText(spec)}

${briefText(b)}

${sourcesText(b, evidence)}

STRUCTURE
1. hook: a striking phenomenon or capability.
2. sections: the narrative. Mechanism and intuition first, then precise detail; a central equation or derivation where it explains (always for AI lessons); one landmark experiment or paper as an experiment block with its logic; 2–3 checks inside the text (one "predict" before a key explanation).
3. ${modelsBrief(spec.track)}
4. ideas: "Open problems and idea seeds": 2–3 concrete research ideas this learner could pursue, each with the data or test that would show whether it works. Not hype: specific, falsifiable, feasible for one researcher.
5. glossary and sources.
(Recap, quiz and review prompts are written separately; don't write them.)

${GUIDE}
${PREFS ? `\n${PREFS}\n` : ""}
${RULES}

${FORMAT}`;

const assessPrompt = (spec, C) => `You are writing the retrieval practice for a lesson of a course for a researcher (an ML expert learning ${spec.track === "bio" ? "biology" : "advanced ML"} to build models). The lesson is below.

${specText(spec)}

LESSON:
${JSON.stringify({ question: C.question, hook: C.hook, sections: C.sections, models: C.models, ideas: C.ideas })}

Write:
1. "recap": 3–5 durable takeaways, one sentence each, precise (not slogans).
2. "quiz": 3–5 multiple-choice questions that are NOT rewordings of the lesson's checks: at least one "recall" of a key mechanism or result, at least one "apply" (use the idea on a new case) and one "transfer" (an unfamiliar situation, e.g. a different organism, dataset or model). Each {"kind": "recall|apply|transfer", "prompt", "choices" (3–4), "answer", "feedbackByChoice" (one per choice, naming the reasoning), "explanation"}.
3. "reviewItems": 4–6 spaced-review prompts, all new questions, varied in kind and difficulty, roughly matching this ladder: tomorrow (recall the core idea), 3 days (the same reasoning on a new case), 7 days (choose between options), 16 days (critique a claim), 35 days (diagnose a new scenario). Each {"kind": "${KINDS.join("|")}", "difficulty": 1|2|3, "prompt", "choices" (3–4) and "answer" (index) and "feedbackByChoice", OR for an open question "answer" (a crisp 1–3 sentence reference answer), "explanation"}. At least two kinds; at least two open questions.

Write whole, plain sentences with the actor first; no clipped notes, no chains of dashes, no morals. Test understanding of the subject, never the wording of the lesson.

${RULES}

Reply with JSON only: {"recap": [...], "quiz": [...], "reviewItems": [...]}`;

const repairPrompt = (spec, C, issues, b, evidence) => `You are revising a lesson so it can be published. Fix every listed issue precisely. The reviewer's fix gives the correct content; put it in the lesson's own voice, in whole plain sentences, without hedging every clause and without adding a paragraph where a phrase will do. When the same false statement appears in several places, fix them all. Do not shorten the lesson: if a fix removes text, replace it with correct explanation.

${specText(spec)}

${briefText(b)}

${sourcesText(b, evidence)}

ISSUES TO FIX:
${issues.map((i) => `- [${i.severity ?? "required"}] ${i.where ?? ""}: ${i.problem}${i.fix ? ` FIX: ${i.fix}` : ""}`).join("\n")}

${RULES}

${FORMAT.replace("REPLY FORMAT (JSON only)", "THE LESSON'S FORMAT (for reference)")}

LESSON (JSON):
${JSON.stringify(C)}

Reply with JSON only, giving ONLY the pieces you change, each complete:
{"changes": [{"where": "<the piece: question | hook | sections[i].heading | sections[i].blocks[j] | models.process | models.design | models.biases[i] | models.tools[i] | ideas[i] | glossary[i] | recap[i] | quiz[i] | reviewItems[i] | sources>", "value": <its complete new content: a string for a text block, heading, recap line, process or design; the whole object for anything else>}, …]}
Pieces you don't list stay exactly as they are.`;

// ---------------------------------------------------------------- assembling and checking

/** The published chapter from the model's content (identity from the syllabus; minutes from the text). */
function assemble(spec, c, prev) {
  const C = {
    schema: 2, kind: "chapter", id: spec.id, version: (prev?.version ?? 0) + 1, track: spec.track, unit: spec.unit.id, title: spec.title,
    minutes: 10, question: c.question, hook: c.hook,
    sections: (c.sections ?? []).map((s) => ({ heading: s.heading, blocks: (s.blocks ?? []).map((b) => (b.type === "diagram" && b.data && b.template !== "flow" && b.data.sourceId == null && b.data.illustrative == null ? { ...b, data: { ...b.data, illustrative: true } } : b)) })),
    models: c.models, ideas: c.ideas, recap: c.recap, quiz: c.quiz,
    reviewItems: (c.reviewItems ?? []).map((it, i) => ({ ...it, id: `${spec.id}:r${i + 1}` })),
    glossary: c.glossary,
    sources: (c.sources ?? []).map((s) => (typeof s === "string" ? { id: s } : s)).filter((s) => CATALOG.has(s.id))
      .map((s) => ({ id: s.id, title: CATALOG.get(s.id).title, url: CATALOG.get(s.id).url, ...(s.locator ? { locator: s.locator } : {}), role: s.role ?? "review" })),
  };
  C.minutes = chapterMinutes(C);
  return C;
}
const contentOf = (C) => { const { schema: _s, kind: _k, id: _i, version: _v, track: _t, unit: _u, title: _ti, minutes: _m, meta: _me, ...rest } = C; return { ...rest, sources: (C.sources ?? []).map((s) => ({ id: s.id, locator: s.locator, role: s.role })) }; };

const OVERCLAIM = /\b(proves?|proven|guarantees?|undeniabl\w*|certainly)\b/i;
function problemsOf(C) {
  const v = validateChapter(C, { curriculum: cur, sources: CATALOG });
  const texts = (C.sections ?? []).flatMap((s) => s.blocks ?? []).filter((b) => b.type === "text").map((b) => b.text);
  const hedges = texts.filter((t) => OVERCLAIM.test(t)).map((t) => `the text says "${t.match(OVERCLAIM)[0]}": is it literally true?`);
  return { errors: v.errors, warnings: [...v.warnings, ...hedges] };
}

/** Source ids that slip into prose become authors and year in words. */
function citeInWords(x, key = "") {
  const re = new RegExp(`\\b(${[...CATALOG.keys()].map((k) => k.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")).join("|")})\\b`, "g");
  const words = (id) => CATALOG.get(id).title.match(/^(.+?) \((\d{4})\)/)?.slice(1, 3).join(" ") ?? id;
  const walk = (v, k) => (typeof v === "string" ? (["id", "url", "source", "sourceId"].includes(k) ? v : v.replace(re, words))
    : Array.isArray(v) ? v.map((x) => walk(x, k)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, kk === "sources" ? x : walk(x, kk)])) : v);
  return walk(x, key);
}

// ---------------------------------------------------------------- the pipeline

const workPath = (id) => `data/lessons/work/${id}.json`;
function loadWork(id, lessonId, specDigest) {
  let w = readJSON(workPath(id), null);
  if (!w || w.spec !== specDigest) w = { id, spec: specDigest, stages: {}, attempts: {}, status: "new" };
  if (REDO && (ONLY.includes(lessonId) || !ONLY.length)) {
    const order = ["draft", "assess", "critique", "repair", "repair2", "recheck", "repair3", "recheck2", "edit"];
    for (const s of order.slice(Math.max(0, order.indexOf(REDO)))) delete w.stages[s];
    w.attempts = {};
  }
  return w;
}
const saveWork = (w) => writeJSON(workPath(w.id), w);
async function stage(w, name, run) {
  if (w.stages[name]) return w.stages[name];
  if (Date.now() > STOP_AT) throw new Budget("this run's time is up; the next run resumes here");
  const took = lessonStart ? percentOf(used(lessonStart)) : 0;
  if (took >= PROVIDER.maxPerLesson) throw new Budget(`this lesson used ${took.toFixed(1)}% of the month's allowance in this run (the limit is ${PROVIDER.maxPerLesson}%); stopped before "${name}"`);
  if ((w.attempts[name] ?? 0) >= MAX_ATTEMPTS) throw new Error(`${name} failed ${MAX_ATTEMPTS} times; redo with --redo ${name}`);
  w.attempts[name] = (w.attempts[name] ?? 0) + 1;
  saveWork(w);
  const before = usageNow();
  try {
    const r = await run();
    w.stages[name] = { at: new Date().toISOString(), model: r.model, tokens: r.tokens, usage: used(before), out: r.out };
    return w.stages[name];
  } catch (e) {
    if (e instanceof Budget) w.attempts[name]--;     // waiting for budget isn't a failed attempt
    throw e;
  } finally {
    addUsage(w, before);     // failed attempts count too
    saveWork(w);
  }
}
/** What this run has sent so far; used(before) is the difference since, addUsage(w, before) adds it to a lesson's total. */
const usageNow = () => { const m = ledger.mine(); return { requests: m.calls, in: m.in, out: m.out, usd: m.usd, allowance: m.allowance }; };
const used = (before) => Object.fromEntries(Object.entries(usageNow()).map(([k, v]) => [k, round(v - before[k])]));
const addUsage = (w, before) => { const u = used(before); w.usage = Object.fromEntries(Object.entries(u).map(([k, v]) => [k, round((w.usage?.[k] ?? 0) + v)])); };
const round = (x) => Math.round(x * 1e4) / 1e4;
let lessonStart = null;     // usage when this run began its current lesson, for the limit per lesson
const session = (id) => `paperoftheday-lesson-${id}`;     // one OpenCode session per lesson
const seriousOf = (r) => (r.out.issues ?? []).filter((i) => i.severity !== "minor");
const logIssues = (name, r) => { for (const i of r.out.issues ?? []) console.log(`    ${name}: [${i.severity}] ${i.where ?? ""}: ${String(i.problem ?? "").slice(0, 300)}`); };

/** The steps a new lesson and a revision share, around one lesson's content `t.C` and its format problems `t.p`. */
function workshop(spec, w, b, evidence, prev, report = "") {
  const write = (label, prompt, maxTokens, effort) => ask(`${spec.id} ${label}`, prompt, WRITERS, { maxTokens, effort, session: session(spec.id) });
  const t = {
    C: null, p: null, write,
    set(content) { t.C = citeInWords(assemble(spec, content, prev)); t.p = problemsOf(t.C); },
    required: () => t.p.errors.map((e) => ({ severity: "required", problem: e })),
    async check(name) {
      const r = await stage(w, name, () => checkScience(contentOf(t.C), { label: `${spec.id} ${name}`, evidence: evidence.text, report, models: CHECKERS, session: session(spec.id) }));
      logIssues(name, r);
      return r;
    },
    async repair(name, issues) {
      const rep = await stage(w, name, () => write(name, repairPrompt(spec, contentOf(t.C), issues, b, evidence.text), 120000, "high"));
      const patched = applyPatches(contentOf(t.C), rep.out.changes);
      if (patched.missing.length) console.warn(`    ${name}: no such piece: ${patched.missing.join(", ")}`);
      t.set(patched.C);
    },
    /** Checks, then repairs and checks again (twice at most) until nothing serious is left. Returns the last full check. */
    async settle(first = "critique") {
      let r = await t.check(first);
      if (!r.out.issues.length && !t.p.errors.length) return r;
      await t.repair("repair", [...t.required(), ...r.out.issues]);
      if (t.p.errors.length) await t.repair("repair2", t.required());
      r = await t.check("recheck");
      if (seriousOf(r).length || t.p.errors.length) {
        await t.repair("repair3", [...t.required(), ...r.out.issues]);
        r = await t.check("recheck2");
      }
      return r;
    },
    /** The line edit; the lesson stays as it was when the edit fails, or breaks its format. */
    async polish() {
      let e;
      try {
        e = await stage(w, "edit", async () => {
          const r = await lineEdit(contentOf(t.C), { prefs: PREFS,
            write: (prompt) => write("edit", prompt, 60000, "high"),
            check: (prompt) => ask(`${spec.id} edit check`, prompt, CHECKERS, { maxTokens: 24000, effort: "low", session: session(spec.id) }) });
          return { model: WRITERS[0], tokens: null, out: { content: r.C, report: r.report } };
        });
      } catch (err) { if (err instanceof Budget) throw err; console.warn(`    edit: skipped: ${redact(err.message)}`); return null; }
      const { C, p } = t;
      t.set(e.out.content);
      if (t.p.errors.length) { console.warn(`    edit: undone: ${t.p.errors.join("; ")}`); t.C = C; t.p = p; return null; }
      console.log(`    edit: ${e.out.report.changed} pieces changed, ${e.out.report.kept.length} kept as they were`);
      for (const k of e.out.report.kept) console.log(`      kept ${k.where}: ${k.why.slice(0, 200)}`);
      return e.out.report;
    },
  };
  return t;
}
const evidenceOf = async (b) => {
  const e = await evidenceFor((b.packet ?? []).map((x) => x.source).filter((id) => CATALOG.has(id)), CATALOG);
  console.log(`  evidence: ${e.used.map((x) => `${x.id} ${x.use}`).join(", ")}`);
  return e;
};
/** Why a lesson can't be published, or null: the last full check must be clean of serious issues, and the format valid. */
const blocked = (r, p) => (seriousOf(r).length ? `the last check still finds: ${seriousOf(r).map((i) => i.problem).join("; ").slice(0, 400)}`
  : p.errors.length ? `${p.errors.length} format problems: ${p.errors.slice(0, 6).join("; ")}` : null);

/** One new lesson through the pipeline: the published chapter, or null when it is held. */
async function writeLesson(spec) {
  let b = brief(spec.id);
  const before = usageNow();
  // A brief that never went through the search for counter-evidence is written again.
  if (!b?.counter) {
    await writeBriefs([spec.id], { batch: 1 });
    CATALOG = catalog(); setSourceIds(CATALOG.keys());
    b = brief(spec.id);
    if (!b?.counter) throw new Error("no brief could be written");
  }
  const w = loadWork(spec.id, spec.id, digest({ id: spec.id, title: spec.title, focus: spec.focus, b, v: 5 }));
  addUsage(w, before);
  const evidence = await evidenceOf(b);
  const t = workshop(spec, w, b, evidence, null);
  const draft = await stage(w, "draft", () => t.write("draft", draftPrompt(spec, b, evidence.text), 60000, "high"));
  const assess = await stage(w, "assess", () => t.write("assess", assessPrompt(spec, draft.out), 40000, "high"));
  t.set({ ...draft.out, ...assess.out });
  const r = await t.settle();
  const why = blocked(r, t.p);
  if (why) return hold(w, why);
  const edit = await t.polish();
  return finish(w, t.C, t.p, evidence.used, edit);
}

/**
 * Line-edits (`edit`) and fully rechecks a published lesson. The new version replaces the old one
 * only when its last full check is clean. A reader's `report` ({ note, at }) goes to the checker; if
 * the lesson can't be settled, it stays as it was and is marked as disputed.
 */
async function reviseLesson(spec, { edit = false, report = null } = {}) {
  const path = `data/lessons/${spec.id}.json`, prev = readJSON(path), b = brief(spec.id);
  const w = loadWork(`revise-${spec.id}`, spec.id, digest({ version: prev.version, edit, at: report?.at ?? null, guide: GUIDE }));
  const evidence = await evidenceOf(b);
  const t = workshop(spec, w, b, evidence, prev, report?.note);
  t.set(contentOf(prev));
  const edited = edit ? await t.polish() : null;
  const r = await t.settle();
  const why = blocked(r, t.p);
  w.status = why ? "needs-work" : "published"; w.problems = why ? [redact(why)] : []; w.published = why ? null : today(); saveWork(w);
  const seen = report ? { feedbackChecked: report.at } : {};
  if (why) {
    console.warn(`  ${spec.id}: not revised: ${redact(why)}`);
    if (report) writeJSON(path, { ...prev, meta: { ...prev.meta, ...seen, disputed: { at: today(), problems: seriousOf(r).map((i) => String(i.problem).slice(0, 300)) } } });
    return null;
  }
  const { disputed: _d, ...meta } = prev.meta;
  const changed = JSON.stringify(contentOf(t.C)) !== JSON.stringify(contentOf(prev));
  const C = { ...t.C, version: changed ? t.C.version : prev.version, meta: { ...meta, ...seen, revised: today(), evidence: evidence.used.filter((x) => t.C.sources.some((s) => s.id === x.id)),
    models: { ...meta.models, ...Object.fromEntries(Object.entries(w.stages).filter(([k]) => k !== "edit" || edited).map(([k, v]) => [k, v.model])) },
    ...(edited ? { edit: edited } : {}), recheck: checkSummary(r), warnings: t.p.warnings } };
  writeJSON(path, C);
  console.log(`  ${spec.id}: ${changed ? `revised (version ${C.version})` : "rechecked, unchanged"}`);
  return C;
}

function hold(w, why) {
  why = redact(why);
  w.status = "needs-work"; w.held = today(); w.problems = [why]; saveWork(w);
  console.warn(`  ${w.id}: not published: ${why}`);
  return null;
}
const checkSummary = (r) => ({ model: r.model, verdict: r.out.verdict, summary: r.out.summary ?? null, claims: r.out.claims?.length ?? null,
  findings: (r.out.issues ?? []).map((i) => ({ severity: i.severity, where: i.where ?? null, problem: String(i.problem ?? "").slice(0, 300) })) });

function finish(w, C, p, evidence, edit) {
  const cited = new Set(C.sources.map((s) => s.id)), last = w.stages.recheck2 ?? w.stages.recheck;
  C.meta = {
    created: today(), models: Object.fromEntries(Object.entries(w.stages).map(([k, v]) => [k, v.model])),
    usage: w.usage,     // every request made for the lesson, its brief and failed attempts included
    evidence: evidence.filter((x) => cited.has(x.id)),
    critique: { ...checkSummary(w.stages.critique), repaired: !!w.stages.repair },
    ...(last ? { recheck: checkSummary(last) } : {}),
    ...(edit ? { edit } : {}),
    warnings: p.warnings,
  };
  writeJSON(`data/lessons/${C.id}.json`, C);
  w.status = "published"; w.problems = []; w.published = today(); saveWork(w);
  console.log(`  ${w.id}: published (${C.minutes} min${p.warnings.length ? `, ${p.warnings.length} warnings` : ""})`);
  return C;
}

// ---------------------------------------------------------------- advanced lessons for a unit

async function outline(unitId) {
  const u = unitOf(cur, unitId);
  if (!u) { console.error(`no unit ${unitId}`); process.exit(2); }
  const prompt = `Propose three ADVANCED lessons to add to a unit of a course for a researcher who builds AI models for biology.

${LEARNER}

${u.track === "bio" ? BIO_DEPTH : ML_DEPTH}

UNIT: ${u.title}
ITS LESSONS (don't repeat them):
${u.lessons.map((l) => `- ${l.title}: ${l.focus}`).join("\n")}

Each proposal goes deeper than the unit (current research, a harder mechanism or theory, an important case), is distinct from the others and from the unit, and would take 8–15 minutes. Reply with JSON only: {"items": [{"title": "<lesson title>", "focus": "<3–5 sentences: what it teaches, the landmark evidence, and what it means for models>"}, 3]}`;
  const r = await ask(`outline ${unitId}`, prompt, WRITERS, { maxTokens: 20000, session: `paperoftheday-outline-${unitId}` });
  const items = (r.out.items ?? []).filter((x) => x?.title && x?.focus).slice(0, 3);
  writeJSON(`data/learn/proposals/${unitId}.json`, { unit: unitId, at: Date.now(), model: r.model, items });
  console.log(`proposals for ${unitId}:\n${items.map((x) => `- ${x.title}`).join("\n")}`);
}

// ---------------------------------------------------------------- run

if (arg("--print-prompt")) { const sp = specs.get(arg("--print-prompt")); console.log(draftPrompt(sp, brief(sp.id))); process.exit(0); }

const works = () => { try { return readdirSync(P("data/lessons/work/")).filter((f) => /^(bio|ml)-[a-z0-9-]+\.json$/.test(f)).map((f) => readJSON(`data/lessons/work/${f}`)); } catch { return []; } };
const waiting = () => writingOrder(cur, readJSON("learn/order.json", { ids: [] }).ids).filter((id) => !existsSync(P(`data/lessons/${id}.json`)) && readJSON(workPath(id), {}).status !== "needs-work");
const list = (s) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((id) => specs.get(id)).filter(Boolean);

/** Percent of the month's allowance a lesson took. */
const percentOf = (u) => (PROVIDER.name === "gemini" ? (100 * (u?.usd ?? 0)) / ledger.cap : PROVIDER.percent(u));
/** What a lesson takes: the median of the latest measured ones, else the provider's estimate. */
function perLesson() {
  const xs = works().filter((w) => w.usage?.requests && (w.published || w.held)).sort((a, b) => String(b.published ?? b.held).localeCompare(String(a.published ?? a.held))).slice(0, 7).map((w) => percentOf(w.usage)).filter((x) => x > 0).sort((a, b) => a - b);
  return xs.length ? xs[Math.floor(xs.length / 2)] : PROVIDER.perLesson;
}
/** data/learn/writing.json, for Settings → Daily run: what was written and held, the allowance, and why it stopped. */
async function report(note, extra = {}) {
  const old = readJSON("data/learn/writing.json", {});
  let meters = old.meters ?? null;
  try { meters = await PROVIDER.meters({ fresh: true }); } catch (e) { note = `${note}; ${redact(e.message)}`; }
  const all = works();
  writeJSON("data/learn/writing.json", { updated: new Date().toISOString(), provider: PROVIDER.label, automatic: MAX_PER_DAY, note: redact(note), meters, spare: SPARE, perLesson: round(perLesson()),
    written: all.filter((w) => w.published).map((w) => ({ id: w.id, on: w.published })).sort((a, b) => b.on.localeCompare(a.on)).slice(0, 30),
    held: all.filter((w) => w.status === "needs-work").map((w) => ({ id: w.id, on: w.held ?? null, why: String(w.problems?.[0] ?? "").slice(0, 200) })),
    ...(old.blocked ? { blocked: old.blocked } : {}), ...extra });
}

const MAX_PER_DAY = Math.max(0, Number(process.env.LESSONS_PER_DAY) || 0);     // 0: nothing is written by itself
const ledger = DRY ? null : openLedger(arg("--outline") ? "outline" : "lessons");
if (arg("--outline")) { await outline(arg("--outline")); console.log(ledger.report()); process.exit(0); }

/** Runs one job and says how it ended; a refusal by the provider stops everything until the owner clears it. */
async function run(spec, job) {
  console.log(`${spec.id}: ${spec.title}`);
  const before = lessonStart = usageNow();
  let outcome;
  try { outcome = (await job()) ? "published" : "held"; }
  catch (e) {
    outcome = e instanceof Refused ? "refused" : e instanceof Budget ? "stopped" : "failed";
    console.warn(`  ${spec.id}: ${outcome}: ${redact(e.message)}`);
    if (outcome === "refused") await report("the provider refused a request", { blocked: { at: new Date().toISOString(), why: redact(e.message).slice(0, 300) } });
    if (outcome === "failed") console.log(`::warning title=Lessons::${spec.id} failed: ${redact(e.message).replace(/\s+/g, " ").slice(0, 200)}`);
  }
  const u = used(before);
  const line = `${u.requests} requests, ${u.in} tokens in, ${u.out} out, ${percentOf(u).toFixed(1)}% of the month's allowance, $${u.usd.toFixed(4)}`;
  console.log(`  ${spec.id}: ${outcome}; ${line}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- **${spec.id}** ${spec.title}: ${outcome} (${line})\n`);
  return outcome;
}

let more = false;
if (args.includes("--daily")) {
  const state = readJSON("data/learn/writing.json", {});
  if (state.blocked) { console.log(`nothing written: ${PROVIDER.label} refused a request on ${state.blocked.at}; remove "blocked" from data/learn/writing.json once that is settled`); process.exit(0); }
  // A lesson a reader reported is rechecked before a new one is written; it counts as today's work.
  const checkedAt = (id) => readJSON(`data/lessons/${id}.json`, null)?.meta?.feedbackChecked;
  const wrong = reported(feedback, checkedAt).find((f) => existsSync(P(`data/lessons/${f.lesson}.json`)));
  const days = works().map((w) => w.published ?? w.held).filter(Boolean).sort();
  const doneToday = days.filter((d) => d === today()).length;
  const meters = await PROVIDER.meters().catch((e) => { console.warn(`allowance unknown: ${redact(e.message)}`); return null; });
  const plan = planDay({ meters, perLesson: perLesson(), doneToday, daysSinceLast: days.length ? Math.round((Date.parse(today()) - Date.parse(days.at(-1))) / 86_400_000) : Infinity, maxPerDay: MAX_PER_DAY });
  const next = wrong ? specs.get(wrong.lesson) : specs.get(waiting()[0]);
  console.log(`today: ${plan.count} to write (${plan.why})${plan.count && next ? `; next: ${next.id}${wrong ? " (reported by a reader)" : ""}` : ""}`);
  if (!DRY) {
    let note = plan.why;
    if (plan.count && next) {
      const outcome = await run(next, () => (wrong ? reviseLesson(next, { report: wrong }) : writeLesson(next)));
      note = `${next.id}: ${outcome}`;
      more = plan.count > 1 && ["published", "held"].includes(outcome);
      reindex();
    }
    await report(note);
  }
} else if (arg("--revise")) {
  for (const spec of list(arg("--revise"))) if (["stopped", "refused"].includes(await run(spec, () => reviseLesson(spec, { edit: true })))) break;
  reindex();
  await report("started by hand");
} else {
  const todo = ONLY.length ? list(ONLY.join(",")) : waiting().slice(0, COUNT).map((id) => specs.get(id));
  console.log(`lessons: ${todo.length} to write${DRY ? " (dry run)" : ""}: ${todo.map((x) => x.id).join(", ")}`);
  if (!DRY) {
    for (const spec of todo) if (["stopped", "refused"].includes(await run(spec, () => writeLesson(spec)))) break;
    reindex();
    await report("started by hand");
  }
}
if (!DRY) console.log(ledger.report());
process.exit(more ? 10 : 0);
