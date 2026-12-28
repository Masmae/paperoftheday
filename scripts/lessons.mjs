// Writes the lessons of the syllabus (learn/curriculum.json) as short chapters (js/schema.js,
// validateChapter), in resumable stages saved to data/lessons/work/<id>.json:
//
//   brief      learn/briefs/<id>.json: key points, misconceptions, verified sources (briefs.mjs; the writer)
//   draft      the chapter: hook, narrative, landmark experiment, checks, models, ideas (the writer:
//              GLM 5.3 on OpenCode Go, then Kimi K3.1 Pro, then Flash-Lite; WRITER_MODELS)
//   assess     recap, quiz and spaced-review prompts, written independently (the writer)
//   checks     deterministic: the validator (structure, lengths, sources, answer formats, math)
//   critique   scientific review: Gemini 4 Carbon for the hard units (HARD_UNITS: theory, algebraic
//              statistics, causal inference), Gemini Helium for the rest; when the month's budget
//              can't afford them, 3.8/3.6 Flash on the free-tier key; never unreviewed
//   repair     fixes the review's issues and any failed checks (the writer), revalidated
//   recheck    a second review (same reviewers) when the first found a critical or major error
//
// Only a chapter that passes the checks and has no unresolved critical or major issue is published
// (data/lessons/<id>.json), with what it cost in meta.cost. Every call is priced and guarded by the
// cost ledger (lib/ledger.mjs); when the lessons' share of the month's budget is used, the run stops
// and keeps its work, and a later run resumes.
//
//   node scripts/lessons.mjs [--count 8] [--only bio-012,ml-034] [--redo draft|assess|critique] [--draft-model gemini-3.6-flash]
//   node scripts/lessons.mjs --outline bio-u03     propose three advanced lessons for a unit (data/learn/proposals/)
//   node scripts/lessons.mjs --bakeoff ml-042 --writers opencode/glm-5.3,opencode/kimi-k3.1-pro,gemini-4-carbon
//        one lesson written by each writer from the same brief and prompt, each through the whole
//        pipeline, saved (held or not) to data/lessons/bakeoff/<id>-<writer>.json for the app's #/bakeoff
//   node scripts/lessons.mjs --reindex             rebuild data/lessons/index.json, items.json, glossary.json
//   node scripts/lessons.mjs --print-prompt <id>   show a lesson's draft prompt
//   --dry-run prints the plan.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { aiKey, AI_KEY_NAME, WRITER_MODELS, redact } from "./lib/papers.mjs";
import { openLedger, Budget } from "./lib/ledger.mjs";
import { ask } from "./lib/ask.mjs";
import { LEARNER, BIO_DEPTH, ML_DEPTH, MATH, bookLine } from "./lib/guide.mjs";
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

// The writer of drafts, assessments and repairs (--draft-model forces one model).
const WRITERS = arg("--draft-model") ? [arg("--draft-model")] : WRITER_MODELS;
// The units whose lessons get the strongest reviewer: deep-learning and learning theory, the
// geometry of data, causal inference, and algebraic statistics.
const HARD_UNITS = new Set(["ml-u01", "ml-u02", "ml-u21", "ml-u22", "ml-u11", "ml-u23"]);
// When the budget can't afford the paid reviewers, Flash on the free-tier key reviews ("free:" never
// falls back to the paid key); when that fails too, the run stops and the lesson waits, unpublished.
const FREE_REVIEW = ["free:gemini-3.8-flash", "free:gemini-3.6-flash"];
const reviewersFor = (spec) => [...(HARD_UNITS.has(spec.unit.id) ? ["gemini-4-carbon", "gemini-4-neon"] : ["gemini-helium", "gemini-4-hydrogen"]), ...FREE_REVIEW];
const MAX_ATTEMPTS = 3;

const cur = loadCurriculum();
const specs = lessonMap(cur);
const catalog = () => new Map(readJSON("learn/sources.json").sources.map((s) => [s.id, s]));
let CATALOG = catalog();
setSourceIds(CATALOG.keys());
const brief = (id) => readJSON(briefPath(id), null);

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
${(spec.books ?? u.books)?.length ? `TEXTBOOK CHAPTERS IT FOLLOWS (follow their structure and depth; never reproduce their text): ${bookLine(spec.books ?? u.books)}` : ""}
NEIGHBOURS IN THE UNIT (don't re-teach them; refer to them in a phrase if needed): before: ${before.join("; ") || "none"}; after: ${after.join("; ") || "none"}`;
};

const briefText = (b) => b ? `BRIEF (the content to teach; all key points must be covered accurately)
KEY POINTS:
${b.keyPoints.map((x) => `- ${x}`).join("\n")}
MISCONCEPTIONS (target them with the checks):
${b.misconceptions.map((x) => `- ${x}`).join("\n")}
${b.derivation ? `DERIVATION / QUANTITATIVE MODEL to work through: ${b.derivation}` : ""}
MODEL ANGLE (starting points; improve and correct them): ${JSON.stringify(b.modelAngle)}
IDEA SEEDS (starting points; sharpen them): ${JSON.stringify(b.ideaSeeds)}
CAUTIONS:
${b.cautions.map((x) => `- ${x}`).join("\n")}` : "BRIEF: none. Work from the focus and well-established knowledge only; be conservative.";

const sourcesText = (b) => {
  const ids = (b?.packet ?? []).map((p) => p.source).filter((id) => CATALOG.has(id));
  return `SOURCES (verified; cite only these, by id, in "sources" and in experiment.source; say what each supports in its locator)
${(b?.packet ?? []).filter((p) => CATALOG.has(p.source)).map((p) => `- ${p.source} [${p.role}]: ${CATALOG.get(p.source).title}${p.facts?.length ? `\n    supports: ${p.facts.join(" ")}` : ""}`).join("\n") || "- none"}
${ids.length ? "" : "With no sources, cite nothing and keep claims to textbook knowledge."}`;
};

// Readability first: earlier lessons were accurate but dense ("quick and cheap but not much human readable").
const READABLE = `HOW IT MUST READ (the most important part: a person reads this on a phone, for pleasure and understanding)
- Write flowing explanatory prose, as the best textbook author or science writer would explain it to a smart colleague over coffee. Each paragraph follows from the one before; the reader always knows why they are being told something.
- Start from something concrete: a specific example, observation, puzzle or question. Only then generalise.
- Build intuition before formalism. Before an equation, say in words what it will say and why it must look that way; after it, read it back in words ("the first term rewards…, the second…"). Walk through a small worked case where it helps.
- Weave definitions into the sentence where a term first appears ("…the velocity field, the direction and speed each point moves at time $t$, …"). Never stack several new terms in one sentence. The glossary repeats them; the text must not depend on it.
- Short paragraphs (2–5 sentences), sentences of varied length, concrete nouns and active verbs, one idea per paragraph.
- Bullets only for genuinely parallel items (steps of a procedure, a short set of options). Never bullets in place of an explanation.
- 3–5 sections, each a real stretch of argument (several paragraphs), not a heading every two lines. A heading is a phrase that says what the section shows.
- No jargon dumps, no filler, no throat-clearing ("In this lesson we will", "It is important to note", "Let's dive in"), no hype, no summary paragraph repeating what was just said.`;

const RULES = `${READABLE}

WRITING RULES
- A short chapter of an excellent textbook, 8–15 minutes: 1,200–2,000 words of narrative (hook, text, experiment) plus the models and ideas sections. Second person is fine; warm, precise, no hype.
- Intuition first, then precision: explain why things happen (mechanism, derivation), then the exact details and quantities.
- Define every technical term the first time, in plain words, and list it in the glossary.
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

const draftPrompt = (spec, b) => `You are writing one lesson of a premium course for a researcher who builds AI models for biology. Write it as the best textbook author in the field would: rigorous, clear, beautifully explained.

${LEARNER}

${spec.track === "bio" ? BIO_DEPTH : ML_DEPTH}

${specText(spec)}

${briefText(b)}

${sourcesText(b)}

STRUCTURE
1. hook: a striking phenomenon or capability.
2. sections: the narrative. Mechanism and intuition first, then precise detail; a central equation or derivation where it explains (always for AI lessons); one landmark experiment or paper as an experiment block with its logic; 2–3 checks inside the text (one "predict" before a key explanation).
3. ${modelsBrief(spec.track)}
4. ideas: "Open problems and idea seeds": 2–3 concrete research ideas this learner could pursue, each with the data or test that would show whether it works. Not hype: specific, falsifiable, feasible for one researcher.
5. glossary and sources.
(Recap, quiz and review prompts are written separately; don't write them.)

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

${RULES}

Reply with JSON only: {"recap": [...], "quiz": [...], "reviewItems": [...]}`;

const critiquePrompt = (spec, C, problems, b) => `You are a rigorous scientific reviewer (${spec.track === "bio" ? "a senior molecular and cell biologist and geneticist who also builds computational models" : "a machine-learning theorist and practitioner who works on biological data"}) checking a lesson before it is published to a researcher who will rely on it. Be specific and strict; do not praise. Quote the exact words you object to.

${specText(spec)}

${b ? `THE BRIEF'S CAUTIONS:\n${b.cautions.map((x) => `- ${x}`).join("\n")}\n${sourcesText(b)}` : ""}

AUTOMATIC CHECKS FOUND (must all be fixed): ${problems.length ? problems.map((p) => `\n- ${p}`).join("") : "none"}

LESSON (JSON):
${JSON.stringify(C)}

CHECKLIST: go through it item by item and report every failure as an issue.
1. Correctness: every mechanism, causal direction, sign, quantity, unit, definition, equation and derivation step. ${spec.track === "ml" ? "Check theorems' statements and assumptions; check each derivation line by line." : "Check the molecular order of events and the genetic logic."}
2. The landmark experiment: is it described correctly (design, result), and does its logic actually support the conclusion drawn? Is attribution right?
3. Oversimplification that would mislead a researcher, and overclaiming (causal claims from correlation; "proves", "always").
4. Sources: does each cited source support what it is cited for? Any author/year in the text not in the sources?
5. "What this means for models": specific to this topic? Are named tools described correctly (inputs, outputs, assumptions)? Are the failure modes real, not invented?
6. Ideas: concrete, falsifiable and feasible, with a real test; no hype or vague "use AI to…".
7. Questions: exactly one defensible answer each; feedback for every choice correct; distractors plausible; quiz and review prompts new and correct.
8. Teaching: intuition before detail, terms defined before use, appropriate depth for an expert in ML${spec.track === "bio" ? " who is new to biology (biology taught as biology, not as data analysis)" : " (research depth, not introductory)"}; within the focus.

Reply with JSON only:
{"verdict": "publish" | "repair", "issues": [{"where": "<path, e.g. sections[2].blocks[1].text>", "severity": "critical|major|minor", "problem": "…", "fix": "<the concrete change, with corrected wording or facts>"}], "summary": "<one sentence on the lesson's scientific quality>"}
"critical" = a factual error a researcher would carry into their work; "major" = misleading, wrong attribution, a broken question; "minor" = wording or emphasis. Use "publish" only with no critical or major issues and no automatic-check problems.`;

const repairPrompt = (spec, C, issues, b) => `You are revising a lesson so it can be published. Fix every listed issue precisely, using the fix given; keep everything else (wording, structure) unchanged unless a fix requires it. Do not shorten the lesson: if a fix removes text, replace it with correct explanation.

${specText(spec)}

${briefText(b)}

${sourcesText(b)}

ISSUES TO FIX:
${issues.map((i) => `- [${i.severity ?? "required"}] ${i.where ?? ""}: ${i.problem}${i.fix ? ` FIX: ${i.fix}` : ""}`).join("\n")}

${RULES}

${FORMAT}

LESSON (JSON):
${JSON.stringify(C)}

Reply with the complete corrected lesson as JSON only, with exactly these fields: {"question", "hook", "sections", "models", "ideas", "glossary", "sources", "recap", "quiz", "reviewItems"}.`;

const recheckPrompt = (spec, C, issues) => `You are a rigorous scientific reviewer. An earlier review of this lesson found the critical errors listed below, and the lesson was revised. Check whether each is now fixed correctly, and whether the revision introduced any new factual error. Be strict.

${specText(spec)}

EARLIER CRITICAL AND MAJOR ISSUES:
${issues.map((i) => `- ${i.where ?? ""}: ${i.problem}${i.fix ? ` (fix asked: ${i.fix})` : ""}`).join("\n")}

REVISED LESSON (JSON):
${JSON.stringify(C)}

Reply with JSON only: {"verdict": "publish" | "repair", "issues": [{"where", "severity": "critical|major|minor", "problem", "fix"}], "summary": "…"}`;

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
    const order = ["draft", "assess", "critique", "repair", "repair2", "recheck"];
    for (const s of order.slice(Math.max(0, order.indexOf(REDO)))) delete w.stages[s];
    w.attempts = {};
  }
  return w;
}
const saveWork = (w) => writeJSON(workPath(w.id), w);
async function stage(w, name, run) {
  if (w.stages[name]) return w.stages[name];
  if ((w.attempts[name] ?? 0) >= MAX_ATTEMPTS) throw new Error(`${name} failed ${MAX_ATTEMPTS} times; redo with --redo ${name}`);
  w.attempts[name] = (w.attempts[name] ?? 0) + 1;
  saveWork(w);
  const before = ledger.mine().usd;
  try {
    const r = await run();
    w.stages[name] = { at: new Date().toISOString(), model: r.model, tokens: r.tokens, usd: round(ledger.mine().usd - before), out: r.out };
    return w.stages[name];
  } catch (e) {
    if (e instanceof Budget) w.attempts[name]--;     // waiting for budget isn't a failed attempt
    throw e;
  } finally {
    // Failed attempts cost money too: the lesson's total counts every call made for it.
    w.usd = round((w.usd ?? 0) + ledger.mine().usd - before);
    saveWork(w);
  }
}
const round = (x) => Math.round(x * 1e4) / 1e4;
const reviewCall = (spec, label, prompt) => ask(label, prompt, reviewersFor(spec), { maxTokens: 24000, effort: "medium" })
  .catch((e) => { throw /quota|skipped/i.test(e.message) && !/ 503 /.test(e.message) ? new Budget(`no reviewer left (${e.message.slice(0, 300)})`) : e; });

/**
 * One lesson through the pipeline. `job` (the bake-off): { writers, workId, path, bakeoff } writes
 * with those writers only, keeps its work and output apart, and saves the chapter even when held.
 */
async function writeLesson(spec, { writers = WRITERS, workId = spec.id, path = `data/lessons/${spec.id}.json`, bakeoff = false } = {}) {
  let b = brief(spec.id);
  const beforeBrief = ledger.mine().usd;
  if (!b) {
    await writeBriefs([spec.id], { batch: 1 });
    CATALOG = catalog(); setSourceIds(CATALOG.keys());
    b = brief(spec.id);
  }
  const prev = readJSON(path, null);
  const w = loadWork(workId, spec.id, digest({ id: spec.id, title: spec.title, focus: spec.focus, b, writers, v: 3 }));
  w.usd = round((w.usd ?? 0) + ledger.mine().usd - beforeBrief);
  // Effort applies to Gemini writers only: thinking is billed as output and counts towards the limit.
  // One OpenCode session per lesson (its cache and usage are grouped by it).
  const session = `paperoftheday-lesson-${workId.replace(/\//g, "-")}`;
  const write = (label, prompt, maxTokens, effort = "low") => ask(`${spec.id} ${label}`, prompt, writers, { maxTokens, effort, session });
  const draft = await stage(w, "draft", () => write("draft", draftPrompt(spec, b), 28000, "medium"));
  const assess = await stage(w, "assess", () => write("assess", assessPrompt(spec, draft.out), 16000));
  let C = citeInWords(assemble(spec, { ...draft.out, ...assess.out }, prev));
  let p = problemsOf(C);
  const crit = await stage(w, "critique", () => reviewCall(spec, `${spec.id} critique`, critiquePrompt(spec, contentOf(C), [...p.errors, ...p.warnings.map((x) => `(warning) ${x}`)], b)));
  for (const i of crit.out.issues ?? []) console.log(`    critique [${i.severity}] ${i.where ?? ""}: ${String(i.problem ?? "").slice(0, 300)}`);
  const serious = (crit.out.issues ?? []).filter((i) => i.severity === "critical" || i.severity === "major");
  const critical = serious.filter((i) => i.severity === "critical");
  if (crit.out.verdict === "publish" && !serious.length && !p.errors.length) return finish(w, C, p, crit.out, path);
  // The bake-off keeps a held chapter too, marked, so all writers can be compared.
  const held = (why) => (bakeoff ? finish(w, C, p, crit.out, path, redact(why)) : hold(w, why));
  const issues = [...p.errors.map((e) => ({ severity: "required", problem: e })), ...serious, ...(crit.out.issues ?? []).filter((i) => i.severity === "minor")];
  const rep = await stage(w, "repair", () => write("repair", repairPrompt(spec, contentOf(C), issues, b), 28000));
  C = citeInWords(assemble(spec, rep.out, prev));
  p = problemsOf(C);
  if (p.errors.length) {
    const rep2 = await stage(w, "repair2", () => write("repair 2", repairPrompt(spec, contentOf(C), p.errors.map((e) => ({ severity: "required", problem: e })), b), 28000));
    C = citeInWords(assemble(spec, rep2.out, prev));
    p = problemsOf(C);
  }
  if (p.errors.length) return held(`${p.errors.length} problems after repair: ${p.errors.slice(0, 6).join("; ")}`);
  if (serious.length) {
    // A substantive correction gets a second strong review before anything is published.
    const re = await stage(w, "recheck", () => reviewCall(spec, `${spec.id} recheck`, recheckPrompt(spec, contentOf(C), serious)));
    const left = (re.out.issues ?? []).filter((i) => i.severity === "critical" || (critical.length && i.severity === "major"));
    for (const i of re.out.issues ?? []) console.log(`    recheck [${i.severity}] ${i.where ?? ""}: ${String(i.problem ?? "").slice(0, 300)}`);
    if (left.length) return held(`the second review still finds: ${left.map((i) => i.problem).join("; ").slice(0, 400)}`);
  }
  return finish(w, C, p, crit.out, path);
}

function hold(w, why) {
  why = redact(why);
  w.status = "needs-work"; w.problems = [why]; saveWork(w);
  console.warn(`  ${w.id}: not published: ${why}`);
  return null;
}

function finish(w, C, p, critique, path, held = null) {
  const models = Object.fromEntries(Object.entries(w.stages).map(([k, v]) => [k, v.model]));
  C.meta = {
    created: today(), models,
    // USD, every call made for the lesson (its brief and failed attempts included); stages: the successful calls.
    cost: { usd: w.usd ?? 0, stages: Object.fromEntries(Object.entries(w.stages).map(([k, v]) => [k, v.usd ?? null])) },
    critique: { model: w.stages.critique?.model ?? null, verdict: critique.verdict, summary: critique.summary ?? null, repaired: !!w.stages.repair, rechecked: w.stages.recheck?.model ?? null,
      findings: (critique.issues ?? []).map((i) => ({ severity: i.severity, where: i.where ?? null, problem: String(i.problem ?? "").slice(0, 300) })) },
    ...(w.stages.recheck ? { recheck: { model: w.stages.recheck.model, verdict: w.stages.recheck.out.verdict, summary: w.stages.recheck.out.summary ?? null,
      findings: (w.stages.recheck.out.issues ?? []).map((i) => ({ severity: i.severity, where: i.where ?? null, problem: String(i.problem ?? "").slice(0, 300) })) } } : {}),
    ...(held ? { held } : {}),
    warnings: p.warnings,
  };
  writeJSON(path, C);
  w.status = held ? "needs-work" : "published"; w.problems = held ? [held] : []; if (!held) w.published = today(); saveWork(w);
  console.log(`  ${w.id}: ${held ? `saved for the bake-off, held: ${held}` : "published"} (${C.minutes} min${p.warnings.length ? `, ${p.warnings.length} warnings` : ""})`);
  return held ? null : C;
}

// ---------------------------------------------------------------- the bake-off

/** Writes `spec` once per writer (same brief, same prompts, same reviewer) into data/lessons/bakeoff/, and indexes what's there. */
async function bakeoff(spec, writers) {
  const rows = [];
  for (const model of writers) {
    const slug = model.replace(/^opencode\//, "").replace(/[^a-z0-9.-]+/gi, "-");
    const before = ledger.mine().usd;
    console.log(`${spec.id} by ${model}`);
    let outcome;
    try { outcome = (await writeLesson(spec, { writers: [model], workId: `bakeoff/${spec.id}-${slug}`, path: `data/lessons/bakeoff/${spec.id}-${slug}.json`, bakeoff: true })) ? "passed review" : "held"; }
    catch (e) { outcome = e instanceof Budget ? "stopped (budget)" : "failed"; console.warn(`  ${spec.id} by ${model}: ${redact(e.message)}`); }
    rows.push(`| ${model} | ${outcome} | $${(ledger.mine().usd - before).toFixed(4)} |`);
    if (outcome === "stopped (budget)") break;
  }
  const dir = "data/lessons/bakeoff/";
  const entries = (existsSync(P(dir)) ? readdirSync(P(dir)) : []).filter((f) => /^(bio|ml)-.+\.json$/.test(f)).sort().map((f) => {
    const C = readJSON(dir + f);
    const words = (C.sections ?? []).flatMap((s) => s.blocks).filter((x) => x.type === "text").reduce((n, x) => n + x.text.split(/\s+/).length, (C.hook ?? "").split(/\s+/).length);
    return { file: f, id: C.id, title: C.title, writer: C.meta?.models?.draft ?? null, minutes: C.minutes, words, held: C.meta?.held ?? null,
      cost: C.meta?.cost?.usd ?? null, review: { model: C.meta?.critique?.model ?? null, verdict: C.meta?.critique?.verdict ?? null, summary: C.meta?.critique?.summary ?? null } };
  });
  writeJSON(`${dir}index.json`, { updated: new Date().toISOString(), entries });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bake-off: ${spec.id}\n\n| Writer | Outcome | Cost in this run |\n|---|---|---|\n${rows.join("\n")}\n\n`);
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
  const r = await ask(`outline ${unitId}`, prompt, WRITER_MODELS, { maxTokens: 6000, session: `paperoftheday-outline-${unitId}` });
  const items = (r.out.items ?? []).filter((x) => x?.title && x?.focus).slice(0, 3);
  writeJSON(`data/learn/proposals/${unitId}.json`, { unit: unitId, at: Date.now(), model: r.model, items });
  console.log(`proposals for ${unitId}:\n${items.map((x) => `- ${x.title}`).join("\n")}`);
}

// ---------------------------------------------------------------- run

if (arg("--print-prompt")) { const sp = specs.get(arg("--print-prompt")); console.log(draftPrompt(sp, brief(sp.id))); process.exit(0); }

const pilot = readJSON("learn/pilot.json", { ids: [], approved: false });
const todo = (ONLY.length ? ONLY : writingOrder(cur, pilot.ids).filter((id) => !existsSync(P(`data/lessons/${id}.json`)) && readJSON(workPath(id), {}).status !== "needs-work").slice(0, COUNT))
  .map((id) => specs.get(id)).filter(Boolean);

if (!DRY && !aiKey()) { console.error(`${AI_KEY_NAME} isn't set`); process.exit(1); }
const ledger = DRY ? null : openLedger(arg("--outline") ? "outline" : "lessons");

if (arg("--outline")) { await outline(arg("--outline")); console.log(ledger.report()); process.exit(0); }
if (arg("--bakeoff")) {
  const spec = specs.get(arg("--bakeoff"));
  if (!spec) { console.error(`no lesson ${arg("--bakeoff")}`); process.exit(2); }
  await bakeoff(spec, (arg("--writers") ?? WRITER_MODELS.join(",")).split(",").map((s) => s.trim()).filter(Boolean));
  console.log(ledger.report());
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `**${ledger.report()}**\n`);
  process.exit(0);
}

console.log(`lessons: ${todo.length} to write${DRY ? " (dry run)" : `; ${ledger.report()}`}: ${todo.map((s) => s.id).join(", ")}`);
const costs = [];
let failed = 0;
// A time budget, so a slow run stops between lessons and its work is still committed (WRITE_MINUTES, default 55).
const deadline = Date.now() + Number(process.env.WRITE_MINUTES || 55) * 60_000;
for (const spec of todo) {
  if (!DRY && Date.now() > deadline) { console.log(`stopping: time budget used; ${spec.id} and later wait for the next run`); break; }
  console.log(`${spec.id}: ${spec.title}`);
  if (DRY) continue;
  const before = ledger.mine().usd;
  let outcome;
  try { outcome = (await writeLesson(spec)) ? "published" : "held"; if (outcome === "held") failed++; }
  catch (e) {
    outcome = e instanceof Budget ? "stopped (budget)" : "failed";
    if (e instanceof Budget) console.log(`stopping: ${e.message}`);
    else { failed++; console.warn(`  ${spec.id}: ${redact(e.message)}`); }
  }
  const usd = ledger.mine().usd - before;
  costs.push(`| ${spec.id} | ${spec.title} | ${outcome} | $${usd.toFixed(4)} |`);
  console.log(`  ${spec.id}: $${usd.toFixed(4)} in this run`);
  if (outcome === "stopped (budget)") break;
}
if (!DRY) {
  reindex();
  console.log(ledger.report());
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Lessons\n\n${costs.length ? `| Lesson | Title | Outcome | Cost in this run |\n|---|---|---|---|\n${costs.join("\n")}\n\n` : ""}**${ledger.report()}**\n`);
}
if (failed) console.log(`::warning title=Lessons::${failed} not published (see data/lessons/work/)`);
