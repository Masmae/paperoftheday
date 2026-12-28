// Writes the course: core lessons, reference topics and journal-club sessions, in the format of
// js/schema.js, with Gemini (Flash-Lite first) through chat() in lib/papers.mjs.
//
//   node scripts/lessons.mjs --kind core [--count 4] [--only u04-04,u01-01] [--redo draft|items|critique]
//   node scripts/lessons.mjs --kind reference [--count 6] [--only ref-bio-091]
//   node scripts/lessons.mjs --kind club [--date 2026-12-27]
//   node scripts/lessons.mjs --reindex          rebuild data/lessons/index.json, items.json, glossary.json
//   add --dry-run to print the plan without calling the AI; --print-prompt <id> shows a draft prompt
//
// Each lesson goes through stages, each one request, saved as it completes in data/lessons/work/
// (committed), so a failed or interrupted run resumes where it stopped:
//   core:       draft → items (transfer, application, explain-back, review items) → critique → repair
//   reference:  draft → critique → repair
//   club:       draft → critique → repair
// Between stages, deterministic checks run: the schema validator and the numeric check of every
// worked and faded example (js/numeric.js). Only what passes both is published. The critique is a
// second reading by a model (not an independent scientific authority); the pilot was also read by hand.
// Requests are counted in the daily ledger (lib/ledger.mjs) and a run stops before the allowance.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { chat, parseJSON, fullText, aiKey, AI_KEY_NAME } from "./lib/papers.mjs";
import { trimForSummary } from "./lib/pick.mjs";
import { openLedger, DAILY_CAP } from "./lib/ledger.mjs";
import { validateLesson, validateReference, validateClub, DATASET_KEYS, KINDS, FIXTURES, setSourceIds } from "../js/schema.js";
import { checkNumbers, checkDataNumbers } from "../js/numeric.js";
import { paperMatches } from "../js/plan.js";
import { tidyAll } from "../js/math.js";

const ROOT = new URL("../", import.meta.url);
const P = (p) => new URL(p, ROOT);
const readJSON = (p, d = undefined) => { try { return JSON.parse(readFileSync(P(p), "utf8")); } catch (e) { if (d !== undefined) return d; throw e; } };
const writeJSON = (p, v) => { mkdirSync(new URL(".", P(p)), { recursive: true }); writeFileSync(P(p), JSON.stringify(v, null, 1) + "\n"); };

const args = process.argv.slice(2);
const arg = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
// --kind course: the next core lessons, or Reference topics once every core lesson with a brief is written.
let KIND = arg("--kind", "core");
const COUNT = Math.max(1, parseInt(arg("--count", "4"), 10) || 4);
const ONLY = (arg("--only", "") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const REDO = arg("--redo", null);
const DATE = arg("--date", null);
const DRY = args.includes("--dry-run");
const REINDEX = args.includes("--reindex");

// Flash-Lite first for drafting and repairs (the largest daily allowance).
// Drafting and repairs use Flash-Lite only: the stronger models' small daily quotas are kept for the critique.
const LITE = ["gemini-3.5-flash-lite"];
// The critique is the scientific check, so only the stronger Flash models review. When both are out of
// quota for the day, the run stops (drafts are kept) and the next run, after midnight Pacific, resumes.
const CRITIC = ["gemini-3.6-flash", "gemini-3.5-flash"];
const RESERVE = 40;              // requests left for the day's paper runs
const MAX_ATTEMPTS = 3;          // per stage, across runs

const course = readJSON("learn/course.json");
const manifest = readJSON("learn/manifest.json");
const catalog = new Map(readJSON("learn/sources.json").sources.map((s) => [s.id, s]));
setSourceIds(catalog.keys());
const datasets = Object.fromEntries(["pbmc3k", "simulations"].map((d) => [d, readJSON(`data/datasets/${d}.json`, null)]).filter(([, v]) => v));
const specs = new Map(course.units.flatMap((u) => u.lessons.map((l) => [l.id, { ...l, unit: u }])));
const skillLabel = new Map(course.skills.map((s) => [s.id, s.label]));
const brief = (id) => readJSON(`learn/briefs/${id}.json`, null);
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 12);
const today = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- indexes (no AI)

/** Rebuilds data/lessons/index.json, items.json (review items by skill) and glossary.json from the published files. */
export function reindex() {
  const index = { updated: new Date().toISOString(), lessons: {}, references: {}, clubs: {} };
  const items = {};
  const glossary = new Map();
  const addTerm = (g, from) => {
    const key = g.term.trim().toLowerCase();
    const cur = glossary.get(key) ?? { term: g.term.trim(), definition: g.definition.trim(), from: [] };
    if (!cur.from.some((f) => f.id === from.id)) cur.from.push(from);
    glossary.set(key, cur);
  };
  const list = (dir, re) => { try { return readdirSync(P(dir)).filter((f) => re.test(f)).sort(); } catch { return []; } };
  for (const f of list("data/lessons/", /^u\d{2}-\d{2}\.json$/)) {
    const L = readJSON(`data/lessons/${f}`);
    if (validateLesson(L, { course, sources: catalog }).errors.length) { console.warn(`index: ${f} doesn't validate; left out`); continue; }
    index.lessons[L.id] = { version: L.version, title: L.title, minutes: L.minutes, skills: L.skills, created: L.meta?.created ?? null };
    for (const it of L.reviewItems) (items[it.skill] ??= []).push({ ...it, lesson: L.id });
    for (const g of L.glossary) addTerm(g, { kind: "lesson", id: L.id, title: L.title });
  }
  for (const f of list("data/reference/", /^ref-.+\.json$/)) {
    const R = readJSON(`data/reference/${f}`);
    if (validateReference(R, { sources: catalog, course }).errors.length) { console.warn(`index: ${f} doesn't validate; left out`); continue; }
    index.references[R.id] = { title: R.title, from: R.from, related: R.related ?? [], created: R.meta?.created ?? null };
    for (const g of R.glossary) addTerm(g, { kind: "reference", id: R.id, title: R.title });
  }
  for (const f of list("data/club/", /^\d{4}-\d{2}-\d{2}\.json$/)) {
    const C = readJSON(`data/club/${f}`);
    if (validateClub(C, { course }).errors.length) { console.warn(`index: ${f} doesn't validate; left out`); continue; }
    index.clubs[C.id] = { date: C.date, title: C.paper.title, paperHref: C.paperHref, teachingValue: C.teachingValue ?? 3, version: C.version ?? 1 };
    for (const g of C.conceptPrimer.terms ?? []) if (g?.term && g?.definition) addTerm(g, { kind: "club", id: C.id, title: C.paper.title });
  }
  // Papers that can carry each lesson's evidence question (scanned from every published day).
  const days = readJSON("data/index.json", { days: [] }).days.map((d) => d.date);
  const papers = {};
  for (const date of days) {
    const rec = readJSON(`data/${date}.json`, null);
    if (!rec) continue;
    [rec.paper, ...(rec.also ?? [])].forEach((p, i) => {
      if (!p) return;
      for (const id of Object.keys(index.lessons)) if (paperMatches(specs.get(id), p)) (papers[id] ??= []).push({ date, also: i ? i - 1 : null, title: p.title });
    });
  }
  for (const id of Object.keys(papers)) papers[id] = papers[id].slice(0, 12);
  writeJSON("data/lessons/papers.json", { updated: index.updated, lessons: papers });
  writeJSON("data/lessons/index.json", index);
  writeJSON("data/lessons/items.json", { updated: index.updated, items });
  writeJSON("data/lessons/glossary.json", { updated: index.updated, terms: [...glossary.values()].sort((a, b) => a.term.localeCompare(b.term)) });
  console.log(`index: ${Object.keys(index.lessons).length} lessons, ${Object.keys(index.references).length} reference topics, ${Object.keys(index.clubs).length} journal clubs, ${glossary.size} glossary terms`);
}

if (REINDEX) { reindex(); process.exit(0); }

// ---------------------------------------------------------------- the AI

class Budget extends Error {}
let ledger = null;

/**
 * JSON from a model, forgiving the slips models make in long answers: LaTeX backslashes left
 * unescaped (\frac, \lambda, \text, whose \f, \t, \b would otherwise read as control characters)
 * and trailing commas.
 */
export function lenientJSON(text) {
  // A LaTeX command whose backslash wasn't doubled would parse as a control character (\text as a tab
  // and "ext"), silently. Double those backslashes first, always.
  const latex = text.replace(/(?<!\\)\\(frac|beta|bar|bf|binom|big[lr]?|boldsymbol|bullet|times|theta|tau|text\w*|tilde|top|to|tfrac|nu|nabla|neq|ne|not|rho|right\w*|rangle|rm|log|ln)(?![A-Za-z])/g, "\\\\$1");
  try { return parseJSON(latex); } catch { /* repair below */ }
  const body = latex.slice(latex.indexOf("{"), latex.lastIndexOf("}") + 1)
    .replace(/\\u(?![0-9a-fA-F]{4})/g, "\\\\u")
    .replace(/\\(?!["\\/bfnrtu])/g, "\\\\")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(body);
}

const dollars = (v) => (typeof v === "string" ? v.replace(/\\\((.+?)\\\)/g, (_, x) => `$${x.trim()}$`).replace(/\\\[([\s\S]+?)\\\]/g, (_, x) => `$$${x.trim()}$$`)
  : Array.isArray(v) ? v.map(dollars) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dollars(x)])) : v);

/** One stage: the first model that returns parseable JSON wins (a garbled answer gets one more try). Counts toward the ledger. */
async function ask(label, prompt, models, { maxTokens = 32000, effort = "medium" } = {}) {
  const errors = [];
  // "High demand" (503) on every model usually passes within minutes: one more round after a pause.
  for (let round = 1; round <= 2; round++) {
  if (round === 2) {
    if (!errors.length || !errors.every((e) => / 503 |skipped/.test(e))) break;
    console.warn(`  ${label}: every model is busy; trying again in 2 minutes`);
    await new Promise((r) => setTimeout(r, 120_000));
  }
  for (const model of models) {
    for (let tryN = 1; tryN <= 2; tryN++) {
      if (ledger.left(RESERVE) <= 0) throw new Budget(`daily allowance reached (${ledger.used()} of ${DAILY_CAP}, ${RESERVE} kept for the paper)`);
      const t0 = Date.now();
      let text, usage;
      try { ({ text, usage } = await chat(model, [{ role: "user", content: prompt }], { maxTokens, effort, timeout: 6 * 60 * 1000 })); }
      catch (e) { errors.push(`${model}: ${e.message}`); console.warn(`  ${label}: ${model}: ${e.message}`); break; }
      try {
        // \( … \) and \[ … \] math becomes $ … $ and $$ … $$ (the app reads dollar delimiters).
      const out = tidyAll(dollars(lenientJSON(text)));
        console.log(`  ${label}: ${model}, ${usage?.total_tokens ?? "?"} tokens, ${Math.round((Date.now() - t0) / 1000)}s`);
        return { out, model, tokens: usage?.total_tokens ?? null };
      } catch (e) { errors.push(`${model}: ${e.message}`); console.warn(`  ${label}: ${model}: unreadable JSON (${e.message})${tryN === 1 ? ", trying again" : ""}`); }
    }
  }
  }
  throw new Error(errors.join("; "));
}

// ---------------------------------------------------------------- shared prompt text

const LEARNER = `THE LEARNER: an experienced machine-learning researcher who works on AI for transcriptomics and multiomics. Fluent in linear algebra, probability, statistics, optimization and deep learning; reads Python. Their biology is practical but unsystematic: they use single-cell data daily without having studied the mechanisms and measurement processes behind it. Do not re-teach ML basics. Use their ML knowledge to explain biology and measurement, without pretending biology behaves like an ML abstraction.`;

const LESSON_MATH = `MATH AND FORMATTING: use $…$ only for formulas, variables and symbols ($E[X_{ig}] = s_i q_{ig}$, $\\lambda$, $P(0) = e^{-\\lambda}$); put a central equation on its own line between $$…$$. Plain numbers, percentages, units and ends of molecules stay plain text: 12 UMIs, 10 bp, 27.7%, 3′ end, 0.56. Gene and protein names, code and identifiers go in backticks (\`GAPDH\`). Write money as "USD 5". In JSON, escape every backslash (\\\\frac).`;

const RULES = `CONTENT RULES
- The lesson serves ONE decision (the objective). Everything in it helps the learner make that decision; cut anything that doesn't.
- Required explanation: 400–600 words in total across 3–5 explanation blocks of 90–180 words each (count them; a program rejects fewer than 320). Short paragraphs. Deeper material goes in blocks with "deep": true (shown only in the 20-minute session).
- Concrete before abstract: a specific case or number first, then the general idea. Explain WHY things happen (mechanism), not just definitions.
- Define every unfamiliar biological term in plain language the first time, and list it in the block's "terms" and in the glossary.
- Include at least one counterexample or failure condition: when the idea breaks or misleads.
- State assumptions next to every equation ("assuming Poisson sampling…").
- Label each explanation block's "status": "established" (textbook mechanism), "assumption" (a modeling assumption), "empirical" (a finding from specific studies), or "open" (debated).
- No universal guarantees ("always", "ensures", "proves", "guarantees") unless literally true. No unsupported causal claims. No false precision: give empirical numbers with their context (which data, which method).
- Numbers shown as data must come from the DATA section, quoted exactly and attributed (the dataset and that it is real or simulated). Any other numbers are illustrative: say "illustrative" in the text or caption, and set "illustrative": true on tables.
- Cite only source ids from SOURCES, each with a locator saying what it supports. Never invent references, URLs or numbers.
- Attribute to a study only what its SOURCE PACKET entry says, in its strength ("found", "in their data"). Do not hang "as shown by …" on textbook background the study did not show.
- Words for zeros: in UMI data a zero is a sampling zero (non-detection); do not call it "dropout" or "zero inflation" except when discussing that debate.
- Checks: exactly one defensible answer; plausible distractors of similar length (the right one must not be the longest); feedback for EVERY choice that names the specific misconception behind it ("Not quite. You treated the count as…"), and confirms the reasoning for the right one.
- CHOICES ARE THE SAME LENGTH: write every choice of a question to within a few words of the others, equally specific and equally hedged. The right answer must NOT be the longest or the only detailed one (a program rejects questions where it is 15% longer than every other choice). Shorten the right answer or lengthen the others.
- Distractors are real misconceptions a smart researcher could hold, never absurd ("UMIs only work at zero depth" is absurd).
- Never write a source id (like squair2021) in any text. If you mention a study in prose, use authors and year in words ("Squair et al. 2021"). Citations go in "sources" only.
- Never invent dataset names, accessions or numbers; describe hypothetical data in words ("a melanoma dataset", "a cohort of 8 donors").
- Hedge what is empirical or debated ("suggests", "in these benchmarks", "often"); "proves", "confirms", "always" and "never" are almost never right in biology.
- Tone: plain, precise, warm, no hype, no filler, no "In this lesson we will". Second person is fine.
${LESSON_MATH}`;


const BLOCKS = `BLOCK TYPES (the "blocks" array, in teaching order)
- {"type":"explanation","status":"established|assumption|empirical|open","text":"<markdown-lite: paragraphs separated by blank lines, **bold**, *italic*, \`code\`, $math$; no headings>","terms":["<terms defined here>"],"deep":false}
- {"type":"diagram","template":"flow|bars|table|scatter|histogram","data":{...},"caption":"<one sentence; say 'illustrative' if the numbers are>","alt":"<a text alternative describing what it shows>","deep":false}
    flow: {"steps":[{"label":"<2-4 words>","detail":"<one sentence shown when tapped>"}, …2-6]}  (a process or causal chain)
    bars: {"unit":"<unit>","categories":["<label>",…≤10],"series":[{"label":"<series>","values":[<one number per category>]},…≤3]}
    table: {"columns":["…"],"rows":[["text or number",…],…],"illustrative":true} or, for real data copied exactly from DATA, {"columns":…,"rows":…,"source":"pbmc3k" or "simulations"} (a program checks every number against the data file)
    scatter / histogram: real data only, by reference: ${JSON.stringify(DATASET_KEYS)} as {"dataset":"pbmc3k","key":"meanvar"} (meanvar: mean–variance with views raw/cp10k/log1p; zeros: observed vs Poisson-expected zero fraction; libsize: histogram of library sizes; noiseCeiling: perfect-predictor correlation vs mean count)
- {"type":"check","prompt":"…","choices":["…",…3-4],"answer":<index>,"feedbackByChoice":["…one per choice…"],"misconception":"<the misconception this check targets>"}
- {"type":"workedExample","title":"…","dataset":"illustrative|pbmc3k|simulations","inputs":{"<name>":<number>,…},"steps":[{"text":"<what and why, may contain $math$>","name":"<identifier, optional>","expr":"<arithmetic over inputs and earlier step names, optional>","value":<number>},…≥3],"result":"…","interpretation":"<what it means and what it does NOT establish>"}
- {"type":"fadedExample","prompt":"…","inputs":{…},"suppliedSteps":[<steps like above>],"missingSteps":[{"prompt":"<what to compute>","name":"<identifier>","expr":"<arithmetic>","answer":<number>,"tolerance":0.02,"unit":"<optional>"}],"hints":["<1-2 hints>"],"solution":"<the full reasoning>","followUp":<a check object>}
- {"type":"code","language":"python","fixture":"${FIXTURES.join("|")}","source":"<≤15 lines that print a result>","explain":["<one note per important line>"],"assumptions":"<what the code assumes>","deep":true}
    fixtures: toy = numpy as np and rng = np.random.default_rng(0) already defined; tiny-adata = an AnnData \`adata\` (300 cells × 100 genes of counts; obs: donor, condition, batch, cell_type); pbmc3k = \`adata\` from scanpy.datasets.pbmc3k() (raw counts), scanpy imported as sc. Code is run on a server and only shown if it runs; print the key result.

WORKED AND FADED EXAMPLES teach the decision, not just arithmetic: 3–5 steps, each with a reason; at least 2 steps compute something new (never a step that just restates an input). The faded example uses new numbers or a new case, supplies the first steps and asks for the NEXT step(s), never one already supplied.

ARITHMETIC: every computed number in worked and faded examples has an "expr" a program recomputes from "inputs" and earlier named steps (operators + - * / ^ and parentheses; functions log (natural), log2, log10, exp, sqrt, abs, min, max, round(x, digits)). Write plain numbers in expr: 10000, not 10,000 (1e4 is also fine). "value"/"answer" is the result rounded sensibly. A mismatch blocks publishing.

REQUIRED: at least 2 explanation blocks, at least 1 diagram, at least 1 check, exactly 1 workedExample and exactly 1 fadedExample outside the deep blocks; explanations come before the worked example; the faded example after it.`;

/** The data a brief points at (e.g. "pbmc3k.pair"), with its provenance, as compact JSON. */
function dataFor(paths = []) {
  const files = {};
  const out = [];
  for (const p of paths) {
    const [file, ...keys] = p.split(".");
    files[file] ??= readJSON(`data/datasets/${file}.json`, null);
    if (!files[file]) continue;
    let v = files[file];
    for (const k of keys) v = v?.[k];
    if (v === undefined) continue;
    const shown = JSON.stringify(v);
    out.push(`${p} = ${shown.length > 3500 ? shown.slice(0, 3500) + "…(truncated)" : shown}`);
  }
  const prov = Object.entries(files).filter(([, f]) => f).map(([k, f]) => `${k}: ${f.title}. Provenance: ${JSON.stringify(f.provenance)}`);
  return out.length ? `DATA (real computed outputs; quote exactly, attribute to the dataset)\n${prov.join("\n")}\n${out.join("\n")}` : "DATA: none for this lesson; all numbers are illustrative and must be labeled so.";
}

const sourcesText = (ids) => {
  const list = (ids?.length ? ids : [...catalog.keys()]).map((id) => catalog.get(id)).filter(Boolean);
  return `SOURCES (cite by id only)\n${list.map((s) => `- ${s.id}: ${s.title}`).join("\n")}`;
};

function briefText(b) {
  if (!b) return "BRIEF: none. Work from the specification and well-established knowledge only; be conservative.";
  const lines = [
    `KEY POINTS (the scientific content to teach; all must be covered accurately):\n${b.keyPoints.map((x) => `- ${x}`).join("\n")}`,
    `MISCONCEPTIONS to target with checks and feedback:\n${b.misconceptions.map((x) => `- ${x}`).join("\n")}`,
    `OPENING (the prediction before any teaching): ${b.opening}`,
    `WORKED EXAMPLE plan: ${b.workedExample}`,
    `FADED EXAMPLE plan: ${b.fadedExample}`,
    b.checks?.length ? `CHECK ideas:\n${b.checks.map((x) => `- ${x}`).join("\n")}` : "",
    b.deeper ? `DEEPER material (deep: true blocks): ${b.deeper}` : "",
    b.code ? `CODE block (deep: true): ${b.code}` : "No code block for this lesson.",
    b.dataUse ? `USING THE DATA: ${b.dataUse}` : "",
    b.paper ? `PAPER LINK (paperLinks): ${b.paper}` : "",
    `CAUTIONS:\n${b.cautions.map((x) => `- ${x}`).join("\n")}`,
    `SOURCE PACKET (what each source supports; stay within it):\n${b.packet.map((p) => `- ${p.source}: ${p.facts.join(" ")}`).join("\n")}`,
  ];
  return lines.filter(Boolean).join("\n\n");
}

function specText(spec) {
  const pre = spec.prerequisites.map((id) => specs.get(id)).filter(Boolean);
  return `UNIT ${spec.unit.n}: ${spec.unit.title} (research question: ${spec.unit.question})
LESSON ${spec.id}: ${spec.title}
THE DECISION (question): ${spec.question}
OBJECTIVE (an observable capability): ${spec.objective}
SKILLS: ${spec.skills.map((s) => `${s} = ${skillLabel.get(s)}`).join("; ")}
${pre.length ? `PREREQUISITES (assume these; give a one-line reminder where needed):\n${pre.map((p) => `- ${p.id} ${p.title}: ${p.objective}`).join("\n")}` : "No prerequisites."}
${spec.case ? "This is the unit's independent case: little new teaching; mostly applying earlier lessons to a new, realistic scenario, with lighter scaffolding." : ""}`;
}

// ---------------------------------------------------------------- core lessons

const draftPrompt = (spec, b) => `You are writing one lesson of a phone-sized course that teaches a researcher to make better scientific judgments with biological data. Write it as an excellent teacher and a careful scientist would.

${LEARNER}

${specText(spec)}

${briefText(b)}

${dataFor(b?.data)}

${sourcesText(b?.packet?.map((p) => p.source))}

${RULES}

${BLOCKS}

Reply with JSON only:
{"minutes": <total minutes for the required part, 6-10>,
 "opening": {"scenario": "<2-3 sentences that set up the decision>", "data": <a table object or null>, "prediction": <a check object: the learner commits before any teaching>},
 "blocks": [<block objects>],
 "glossary": [{"term": "…", "definition": "<1-2 plain sentences>"}, …4-8],
 "sources": [{"id": "<source id>", "locator": "<what it supports here, in a few words, e.g. 'zeros match a negative binomial without zero inflation'; no page numbers>"}, …],
 "paperLinks": [{"concept": "<the idea>", "evidenceQuestion": "<a question to ask of a real paper's methods or results>", "lookFor": ["<what a good answer considers>", …2-3]}, …1-2]}`;

const itemsPrompt = (spec, draft) => `You are adding the practice parts to a lesson of a course for a researcher. The lesson (JSON) is below.

${LEARNER}

${specText(spec)}

LESSON SO FAR:
${JSON.stringify({ opening: draft.opening, blocks: draft.blocks })}

Write:
1. "transfer": one NEW scenario (different data, different context) where the learner must apply the same decision without hints. {"scenario":"…","task":"…","choices":["…",3-4],"answer":<index>,"feedbackByChoice":["…"],"explanation":"…","rubric":["<2-4 points a full answer contains>"]}
2. "applyToWork": connects the idea to the learner's own analysis, without uploading anything. {"prompt":"<ask them to think of their last dataset>","options":["<3-4 questions they can answer about their own data>"],"suggestedCheck":"<one concrete check to run, phrased as a to-do>","expectedObservation":"<what they'd see if all is well, and if not>","caveats":["…"]}
3. "teachBack": {"prompt":"<explain it to a colleague…>","referenceAnswer":"<3-4 sentences>","essentialPoints":["<2-4 points to self-check>"]}
4. "reviewItems": spaced-retrieval questions, ${spec.skills.length > 1 ? "4-5" : "5-6"} PER SKILL (skills: ${spec.skills.join(", ")}), all NEW (never a rewording of the lesson's checks or the transfer), varied in kind and difficulty, roughly matching this ladder: tomorrow (recall the key idea), 3 days (same reasoning with new numbers), 7 days (choose between options for a new case), 16 days (critique a claim), 35 days (diagnose a new scenario).
   Each: {"skill":"<skill id>","kind":"${KINDS.join("|")}","difficulty":1|2|3,"prompt":"…","choices":["…",3-4] or omitted for an open question,"answer":<index if choices, else a 1-3 sentence reference answer>,"feedbackByChoice":["…"] (with choices),"explanation":"<why, 1-2 sentences>"}
   Include at least one "transfer" kind per lesson and at least 2 kinds per skill. Open questions are self-assessed against the reference answer, so make the answer crisp.

${RULES}

Reply with JSON only: {"transfer": {...}, "applyToWork": {...}, "teachBack": {...}, "reviewItems": [...]}`;

const critiquePrompt = (spec, L, problems, b) => `You are a rigorous reviewer (a computational biologist and statistician) checking a lesson before it is published to a researcher who will rely on it. Be specific and strict; do not praise. Lessons written quickly usually contain several problems: find them. Quote the exact words you object to.

${specText(spec)}

${b ? `THE BRIEF'S CAUTIONS:\n${b.cautions.map((x) => `- ${x}`).join("\n")}\nSOURCE PACKET:\n${b.packet.map((p) => `- ${p.source}: ${p.facts.join(" ")}`).join("\n")}` : ""}

${dataFor(b?.data)}

AUTOMATIC CHECKS FOUND (must all be fixed): ${problems.length ? problems.map((p) => `\n- ${p}`).join("") : "none"}

LESSON (JSON):
${JSON.stringify(L)}

Go through this CHECKLIST item by item, for every block, check, feedback text, review item and the transfer case. Report every failure as an issue.
1. Mechanism direction: is every causal arrow and sign right (what increases or decreases what, what comes first: transcription, capture, reverse transcription, amplification, sequencing; burst size versus frequency; depth versus zeros)?
2. Causal overclaims: does any sentence infer causation, regulation or "drives" from correlation, co-expression, accessibility, attention or a prediction, without saying so?
3. Units and magnitudes: are units, scales and orders of magnitude right (µm versus mm, counts versus CPM versus log, fractions versus percentages, per cell versus per sample)? Do numbers match DATA and the source packet exactly?
4. Named methods: is every named method, assay, model, metric or statistic defined correctly (what it takes as input, what it outputs, what it assumes: scVI, Harmony, pseudobulk, NB dispersion, Spearman versus Pearson, AUROC, macro versus micro averaging, ...)?
5. Sources: does each claim attributed to a study match what that study shows (see the source packet)? Flag any claim stronger than its source, and any author/year in the text that isn't in the sources list.
6. Biological versus technical variation: is any technical effect (capture, depth, batch, ambient RNA, dissociation, sampling) described as biology, or the reverse?
7. Assessment validity: exactly one defensible answer per check; feedback for every choice is factually right and names the misconception; distractors plausible; review items genuinely new.
8. Teaching: concrete before abstract, terms defined before use, a counterexample or failure condition, the objective achieved.

Reply with JSON only:
{"verdict": "publish" | "repair", "issues": [{"where": "<path, e.g. blocks[3].text>", "severity": "critical|major|minor", "problem": "…", "fix": "<the concrete change>"}], "summary": "<one sentence>"}
Use "publish" only if there are no critical or major issues and no automatic-check problems.`;

const explanationWords = (L) => (L.blocks ?? []).filter((x) => x.type === "explanation" && !x.deep).reduce((n, x) => n + String(x.text ?? "").split(/\s+/).filter(Boolean).length, 0);
const repairPrompt = (spec, L, issues, b) => `You are revising a lesson so it can be published. Fix every listed issue precisely; keep everything else (wording, structure, ids) unchanged unless a fix requires it.

${specText(spec)}

${briefText(b)}

${dataFor(b?.data)}

${sourcesText(b?.packet?.map((p) => p.source))}

ISSUES TO FIX:
${issues.map((i) => `- [${i.severity ?? "required"}] ${i.where ?? ""}: ${i.problem}${i.fix ? ` FIX: ${i.fix}` : ""}`).join("\n")}

LENGTH: the explanation blocks outside the deeper material now total ${explanationWords(L)} words. After your fixes they must total 400–600 words (a program rejects fewer than 320). If a fix removes or shortens text, add explanation elsewhere: a concrete example, a mechanism step or a failure condition.

${RULES}

${BLOCKS}

LESSON (JSON):
${JSON.stringify(L)}

Reply with the complete corrected lesson as JSON only, with exactly these fields: {"minutes", "opening", "blocks", "glossary", "sources" ([{id, locator}]), "paperLinks", "transfer", "applyToWork", "teachBack", "reviewItems"}.`;

/** The published lesson from the stage outputs (content fields from the model; identity from the spec). */
function assemble(spec, content, prev) {
  const c = content ?? {};
  const items = (c.reviewItems ?? []).map((it, i) => ({ ...it, id: `${spec.id}:r${i + 1}` }));
  const sources = (c.sources ?? []).map((s) => (typeof s === "string" ? { id: s } : s)).filter((s) => catalog.has(s.id))
    .map((s) => ({ id: s.id, title: catalog.get(s.id).title, url: catalog.get(s.id).url, ...(s.locator ? { locator: s.locator } : {}) }));
  return {
    schema: 1, id: spec.id, version: (prev?.version ?? 0) + 1,
    title: spec.title, question: spec.question, objective: spec.objective, skills: spec.skills, prerequisites: spec.prerequisites,
    minutes: Math.round(Number(c.minutes) || 8),
    opening: c.opening ? { ...c.opening, data: c.opening.data ? numericCells(c.opening.data) : null } : c.opening,
    blocks: (c.blocks ?? []).map((b) => (b.type === "code" ? { ...b, deep: true } : b.type === "diagram" && b.template === "table" ? { ...b, data: numericCells(b.data) } : b)),
    transfer: c.transfer, applyToWork: c.applyToWork, teachBack: c.teachBack, reviewItems: items,
    glossary: c.glossary, sources, paperLinks: c.paperLinks,
  };
}
/** Strips the identity fields so a model sees (and returns) only the content. */
const contentOf = (L) => { const { schema: _s, id: _i, version: _v, title: _t, question: _q, objective: _o, skills: _k, prerequisites: _p, meta: _m, ...rest } = L; return { ...rest, sources: (L.sources ?? []).map((s) => ({ id: s.id, locator: s.locator })) }; };

const OVERCLAIM = /\b(proves?|proven|confirms?|guarantees?|always|never|undeniabl\w*|certainly)\b/i;
function problemsOf(L, validate) {
  const v = validate(L);
  const n = checkNumbers(L);
  const data = checkDataNumbers(L, datasets);
  const hedges = (L.blocks ?? []).filter((b) => b.type === "explanation" && OVERCLAIM.test(b.text)).map((b) => `an explanation says "${b.text.match(OVERCLAIM)[0]}": is it literally true?`);
  return { errors: [...v.errors, ...n.problems, ...data], warnings: [...v.warnings, ...hedges], numeric: n };
}

/**
 * Source ids that slip into prose ("(bakken2018)") become authors and year in words ("(Bakken et al. 2018)"),
 * from the catalogue's titles, so a model's habit doesn't cost a repair. Ids in "sources" stay as they are.
 */
const SOURCE_WORD = new RegExp(`\\b(${[...catalog.keys()].map((k) => k.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")).join("|")})\\b`, "g");
const inWords = (id) => catalog.get(id).title.match(/^(.+?) \((\d{4})\)/)?.slice(1, 3).join(" ") ?? id;
export function citeInWords(x, key = "") {
  if (typeof x === "string") return key === "id" || key === "url" ? x : x.replace(SOURCE_WORD, inWords);
  if (Array.isArray(x)) return x.map((v) => citeInWords(v, key));
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "sources" ? v : citeInWords(v, k)]));
  return x;
}

/** Numbers models write as strings in tables ("1,144") become numbers. */
const numericCells = (t) => (t?.rows ? { ...t, rows: t.rows.map((r) => r.map((x) => (typeof x === "string" && /^-?\d[\d,]*(\.\d+)?$/.test(x.trim()) ? Number(x.replace(/,/g, "")) : x))) } : t);

// Work files: the saved output of each stage.
const workPath = (id) => `data/lessons/work/${id}.json`;
function loadWork(id, specDigest) {
  let w = readJSON(workPath(id), null);
  if (!w || w.spec !== specDigest) w = { id, spec: specDigest, stages: {}, attempts: {}, status: "new" };
  if (REDO && (ONLY.includes(id) || !ONLY.length)) {
    const order = ["draft", "items", "critique", "repair", "repair2"];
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
  const r = await run();
  w.stages[name] = { at: new Date().toISOString(), model: r.model, tokens: r.tokens, out: r.out };
  saveWork(w);
  return w.stages[name];
}

/**
 * Drives one item (lesson, reference topic or club) through draft → [items] → critique → repair.
 * `steps` gives the prompts and how to assemble and validate. Returns the published object or null.
 */
async function pipeline(id, specDigest, steps) {
  const w = loadWork(id, specDigest);
  const draft = await stage(w, "draft", () => ask(`${id} draft`, steps.draft(), steps.models));
  let content = draft.out;
  if (steps.items) {
    const items = await stage(w, "items", () => ask(`${id} items`, steps.items(content), steps.models));
    content = { ...content, ...items.out };
  }
  let doc = citeInWords(steps.assemble(content));
  let p = problemsOf(doc, steps.validate);
  const crit = await stage(w, "critique", () => ask(`${id} critique`, steps.critique(steps.contentOf(doc), [...p.errors, ...p.warnings.map((x) => `(warning) ${x}`)]), steps.criticModels ?? steps.models, { maxTokens: 16000, effort: "high" })
    .catch((e) => { throw /quota|skipped/.test(e.message) && !/ 503 /.test(e.message) ? new Budget(`no strong reviewer left today (${e.message.slice(0, 120)})`) : e; }));
  // The findings go into the run log (and stay in the work file).
  for (const i of crit.out.issues ?? []) console.log(`    critique [${i.severity}] ${i.where ?? ""}: ${String(i.problem ?? "").slice(0, 300)}`);
  const serious = (crit.out.issues ?? []).filter((i) => i.severity === "critical" || i.severity === "major");
  const pass = (x) => !x.errors.length;
  if (crit.out.verdict === "publish" && !serious.length && pass(p)) return finish(w, doc, p, crit.out, steps);
  const issues = [...p.errors.map((e) => ({ severity: "required", problem: e })), ...serious, ...(crit.out.issues ?? []).filter((i) => i.severity === "minor")];
  const rep = await stage(w, "repair", () => ask(`${id} repair`, steps.repair(steps.contentOf(doc), issues), steps.models));
  doc = citeInWords(steps.assemble(rep.out));
  p = problemsOf(doc, steps.validate);
  if (!pass(p)) {
    // Only deterministic problems are left: one more, narrower repair.
    const rep2 = await stage(w, "repair2", () => ask(`${id} repair 2`, steps.repair(steps.contentOf(doc), p.errors.map((e) => ({ severity: "required", problem: e }))), steps.models));
    doc = citeInWords(steps.assemble(rep2.out));
    p = problemsOf(doc, steps.validate);
  }
  if (!pass(p)) {
    w.status = "needs-work"; w.problems = p.errors; saveWork(w);
    console.warn(`  ${id}: not published, ${p.errors.length} problems:\n    ${p.errors.slice(0, 12).join("\n    ")}`);
    return null;
  }
  return finish(w, doc, p, crit.out, steps);
}

function finish(w, doc, p, critique, steps) {
  const models = Object.fromEntries(Object.entries(w.stages).map(([k, v]) => [k, v.model]));
  doc.meta = {
    created: today(), models, numeric: { ok: p.numeric.ok, checked: p.numeric.checked },
    critique: { model: w.stages.critique?.model ?? null, verdict: critique.verdict, summary: critique.summary ?? null, issues: (critique.issues ?? []).length, repaired: !!w.stages.repair,
      findings: (critique.issues ?? []).map((i) => ({ severity: i.severity, where: i.where ?? null, problem: String(i.problem ?? "").slice(0, 240) })) },
    warnings: p.warnings,
  };
  steps.publish(doc);
  w.status = "published"; w.problems = []; w.published = today(); saveWork(w);
  console.log(`  ${w.id}: published (${p.numeric.checked} numbers checked${p.warnings.length ? `, ${p.warnings.length} warnings` : ""})`);
  return doc;
}

async function writeCore(spec) {
  const b = brief(spec.id);
  const prevPath = `data/lessons/${spec.id}.json`;
  const prev = readJSON(prevPath, null);
  const validate = (L) => validateLesson(L, { course, sources: catalog });
  return pipeline(spec.id, digest({ spec: { ...spec, unit: spec.unit.id }, b, v: 1 }), {
    models: LITE, criticModels: CRITIC,
    draft: () => draftPrompt(spec, b),
    items: (draft) => itemsPrompt(spec, draft),
    critique: (L, problems) => critiquePrompt(spec, L, problems, b),
    repair: (L, issues) => repairPrompt(spec, L, issues, b),
    assemble: (content) => assemble(spec, content, prev),
    contentOf, validate,
    publish: (doc) => writeJSON(prevPath, doc),
  });
}

// ---------------------------------------------------------------- reference topics

const refBrief = (b) => (b ? `KEY POINTS (teach these accurately):\n${b.keyPoints.map((x) => `- ${x}`).join("\n")}\nWORKED EXAMPLE plan: ${b.workedExample}\nCAUTIONS:\n${b.cautions.map((x) => `- ${x}`).join("\n")}\nSOURCE PACKET:\n${b.packet.map((p) => `- ${p.source}: ${p.facts.join(" ")}`).join("\n")}` : "");

const refPrompt = (e, related, b) => `You are writing a short REFERENCE topic for a course that teaches a researcher to make better scientific judgments with biological data. Reference topics are optional: a compact, accurate explanation of one topic in the same interactive format as the lessons, but shorter.

${LEARNER}

TOPIC: ${e.title}
WHAT IT COVERED IN THE OLD SYLLABUS: ${e.focus}
${related ? `RELATED CORE LESSON (link the topic to it in one sentence): ${related.id} ${related.title}: ${related.objective}` : ""}

${refBrief(b)}

${sourcesText(b?.packet?.map((p) => p.source) ?? null)}
If none of these sources supports the topic, cite only what fits; you may cite zero sources only if a textbook-level statement is all you make, but prefer citing.

${RULES.replace("Required explanation: 400–600 words in total across 3–5 explanation blocks of 90–180 words each (count them; a program rejects fewer than 320).", "Explanation: 150–400 words in total across 1–3 explanation blocks.")}

${BLOCKS.replace(/REQUIRED:.*$/s, "REQUIRED: 1–3 explanation blocks (the mechanism), optionally 1 diagram, exactly 1 workedExample (with computed steps), and 1–2 check blocks. No fadedExample, no code.")}

Reply with JSON only:
{"summary": "<one sentence: what this topic explains and why it matters for analyzing biological data>",
 "blocks": [<block objects>],
 "glossary": [{"term":"…","definition":"…"}, …3-6],
 "sources": [{"id":"<source id>","locator":"…"}]}`;

const refCritique = (e, R, problems, b) => `You are a rigorous reviewer (a biologist and statistician) checking a short reference topic before publication. Be strict.
TOPIC: ${e.title}
${refBrief(b)}
AUTOMATIC CHECKS FOUND: ${problems.length ? problems.join("; ") : "none"}
TOPIC (JSON): ${JSON.stringify(R)}
Check scientific accuracy, overclaiming, that the worked example teaches the idea and its arithmetic is right, that the check has one defensible answer with specific feedback, and that sources support what they're cited for.
Reply with JSON only: {"verdict":"publish"|"repair","issues":[{"where":"…","severity":"critical|major|minor","problem":"…","fix":"…"}],"summary":"…"}`;

const refRepair = (e, R, issues, b) => `Revise this reference topic so it can be published. Fix every issue; keep the rest.
TOPIC: ${e.title}
${refBrief(b)}
ISSUES:
${issues.map((i) => `- [${i.severity ?? "required"}] ${i.where ?? ""}: ${i.problem}${i.fix ? ` FIX: ${i.fix}` : ""}`).join("\n")}
${sourcesText(null)}
${BLOCKS.replace(/REQUIRED:.*$/s, "REQUIRED: 1–3 explanation blocks, optionally 1 diagram, exactly 1 workedExample, 1–2 checks. No fadedExample, no code.")}
${LESSON_MATH}
TOPIC (JSON): ${JSON.stringify(R)}
Reply with the complete corrected topic as JSON only: {"summary","blocks","glossary","sources"}.`;

async function writeReference(e) {
  const related = specs.get(e.target ?? e.related ?? "") ?? null;
  const path = `data/reference/${e.reference}.json`;
  const prev = readJSON(path, null);
  const assembleRef = (c) => ({
    schema: 1, kind: "reference", id: e.reference, version: (prev?.version ?? 0) + 1, from: e.id, title: e.title,
    summary: c.summary, blocks: (c.blocks ?? []).filter((b) => b.type !== "code" && b.type !== "fadedExample").map((b) => ({ ...b, deep: false })),
    glossary: c.glossary ?? [],
    sources: (c.sources ?? []).map((s) => (typeof s === "string" ? { id: s } : s)).filter((s) => catalog.has(s.id))
      .map((s) => ({ id: s.id, title: catalog.get(s.id).title, url: catalog.get(s.id).url, ...(s.locator ? { locator: s.locator } : {}) })),
    related: [e.target, e.related].filter(Boolean),
  });
  const b = brief(e.reference);
  const refContent = (R) => ({ summary: R.summary, blocks: R.blocks, glossary: R.glossary, sources: R.sources.map((s) => ({ id: s.id, locator: s.locator })) });
  return pipeline(e.reference, digest({ e, b, v: 1 }), {
    models: LITE, criticModels: CRITIC,
    draft: () => refPrompt(e, related, b),
    critique: (R, problems) => refCritique(e, R, problems, b),
    repair: (R, issues) => refRepair(e, R, issues, b),
    assemble: assembleRef, contentOf: refContent,
    validate: (R) => validateReference(R, { sources: catalog, course }),
    publish: (doc) => writeJSON(path, doc),
  });
}

// ---------------------------------------------------------------- journal club

const clubPrompt = (rec, p, text) => `You are preparing a 12-minute journal-club session on one paper for a researcher, on a phone. The session is paper-first: predict what evidence would convince you, inspect the key evidence, learn the one concept needed to judge it, critique the claim, write a one-sentence verdict. Also write 2-3 "evidence challenge" questions for the paper's reader page ("What does this result establish?").

${LEARNER}

PAPER: ${p.title}
VENUE: ${p.venue}${p.preprint ? " (preprint)" : ""}, ${rec.date}
AI SUMMARY (from the full text, may contain errors; the full text wins):
${JSON.stringify({ tldr: p.summary?.tldr, approach: p.summary?.approach, findings: p.summary?.findings, result: p.summary?.result, evidence: p.summary?.evidence, limitations: p.summary?.limitations })}
${p.figure ? `KEY FIGURE: ${p.figure.label}: ${p.figure.title ?? ""}` : ""}

FULL TEXT (may be truncated):
${text}

CORE LESSONS (link the concept primer to the best-fitting one by id, or null):
${[...specs.values()].map((l) => `${l.id}: ${l.title}`).join("\n")}

RULES: quote numbers exactly as the paper reports them, with their figure or table; never invent a result; if something isn't reported, say so. Checks have exactly one defensible answer and feedback per choice naming the misconception. No overclaiming in your own text. "teachingValue" (1-5): how well this paper teaches a transferable judgment (5 = an exceptionally clear case of a general pitfall or principle); be honest.
${LESSON_MATH}

Reply with JSON only:
{"teachingValue": <1-5>, "teachingWhy": "<one sentence>",
 "researchQuestion": "<the question the paper tries to answer>",
 "studyDesign": {"population": "…", "assay": "…", "intervention": "<or 'none (observational)'>", "outcome": "<what is measured as success>"},
 "prediction": {"prompt": "<What evidence would convince you that …?>", "choices": ["…",3-4], "answer": <index>, "feedbackByChoice": ["…"]},
 "evidence": {"source": "<Figure/Table>", "figureRef": "<e.g. Fig. 4B>", "observation": "<what the authors observed, with numbers>", "metric": "<the metric and what it measures>", "comparator": "<what it's compared against>", "question": {"prompt": "<what does this observation establish?>", "choices": ["…",3-4], "answer": <index>, "feedbackByChoice": ["…one per choice…"]}},
 "conceptPrimer": {"text": "<120-300 words: the one concept needed to judge the evidence; markdown-lite>", "lesson": "<core lesson id or null>", "terms": [{"term":"…","definition":"…"}]},
 "critique": {"claim": "<the paper's central claim, fairly stated>", "question": {"prompt": "<which alternative explanation or missing evidence matters most?>", "choices": ["…",3-4], "answer": <index>, "feedbackByChoice": ["…one per choice…"]}, "alternatives": ["<alternative explanations>", …2-4], "missingEvidence": ["<what would strengthen it>", …1-3]},
 "verdict": {"prompt": "In one sentence: what does this paper establish, and what doesn't it?", "workedAnswer": "<a model verdict>", "rubric": ["<2-4 points a good verdict contains>"]},
 "challenge": [{"question": "<a pointed question about a specific reported result>", "answer": "<No/Yes/Partly + one sentence>", "explanation": "<2-3 sentences>"}, …2-3]}`;

const clubCritique = (C, problems, text) => `You are a rigorous reviewer checking a journal-club session against the paper before publication. Verify every number and claim against the full text; flag anything not in the paper, misquoted, overclaimed, or any check without exactly one defensible answer.
AUTOMATIC CHECKS FOUND: ${problems.length ? problems.join("; ") : "none"}
FULL TEXT (may be truncated):
${text.slice(0, 60000)}
SESSION (JSON): ${JSON.stringify(C)}
Reply with JSON only: {"verdict":"publish"|"repair","issues":[{"where":"…","severity":"critical|major|minor","problem":"…","fix":"…"}],"summary":"…"}`;

const clubRepair = (C, issues, text) => `Revise this journal-club session so it can be published. Fix every issue using the full text; keep the rest unchanged.
ISSUES:
${issues.map((i) => `- [${i.severity ?? "required"}] ${i.where ?? ""}: ${i.problem}${i.fix ? ` FIX: ${i.fix}` : ""}`).join("\n")}
FULL TEXT (may be truncated):
${text.slice(0, 60000)}
${LESSON_MATH}
SESSION (JSON): ${JSON.stringify(C)}
Every "question" (evidence.question, critique.question) and "prediction" is an object {"prompt", "choices", "answer", "feedbackByChoice"}, never a plain string.
Reply with the complete corrected session as JSON only, with the same fields.`;

async function writeClub(date) {
  const rec = readJSON(`data/${date}.json`, null);
  if (!rec?.paper) throw new Error(`no paper for ${date}`);
  const p = rec.paper;
  if (!p.summary) throw new Error(`the ${date} paper has no summary (needs open full text)`);
  const ft = await fullText(p);
  if (!ft) throw new Error("no open full text");
  const text = trimForSummary(ft.text);
  const path = `data/club/${date}.json`;
  const prev = readJSON(path, null);
  // Models sometimes file a check under another key ("check", "mcq"): find the object with choices.
  const checkIn = (o) => (o?.question?.choices ? o.question : Object.values(o ?? {}).find((v) => v && typeof v === "object" && Array.isArray(v.choices)) ?? o?.question);
  const assembleClub = (c) => ({
    schema: 1, kind: "club", id: `club-${date}`, version: (prev?.version ?? 0) + 1, date, paperHref: `#/day/${date}`,
    paper: { title: p.title, venue: p.venue, doi: p.doi ?? null, url: p.url ?? null }, source: ft.source,
    ...c, conceptPrimer: { ...c.conceptPrimer, lesson: specs.has(c.conceptPrimer?.lesson) ? c.conceptPrimer.lesson : null },
    evidence: c.evidence ? { ...c.evidence, question: checkIn(c.evidence) } : c.evidence,
    critique: c.critique ? { ...c.critique, question: checkIn(c.critique) } : c.critique,
  });
  const clubContent = ({ schema: _s, kind: _k, id: _i, version: _v, date: _d, paperHref: _h, paper: _p, source: _so, meta: _m, ...rest }) => rest;
  return pipeline(`club-${date}`, digest({ date, title: p.title, v: 1 }), {
    models: LITE, criticModels: CRITIC,
    draft: () => clubPrompt(rec, p, text),
    critique: (C, problems) => clubCritique(C, problems, text),
    repair: (C, issues) => clubRepair(C, issues, text),
    assemble: assembleClub, contentOf: clubContent,
    validate: (C) => validateClub(C, { course }),
    publish: (doc) => writeJSON(path, doc),
  });
}

// ---------------------------------------------------------------- run

// --publish-work <id> [--patch file.json]: editorial publishing. Takes the last saved stage of a core
// lesson's work file, applies a hand-written patch ({ "blocks[2].text": "…", "insertBlocks": [{ at, block }] }),
// runs every deterministic check, and publishes it marked as edited by hand. No AI.
if (arg("--publish-work")) {
  const id = arg("--publish-work"), spec = specs.get(id), w = readJSON(workPath(id));
  const st = w.stages;
  let content = st.repair2?.out ?? st.repair?.out ?? { ...st.draft.out, ...st.items.out };
  content = structuredClone(content);
  const patch = arg("--patch") ? JSON.parse(readFileSync(arg("--patch"), "utf8")) : {};
  for (const { at, block } of (patch.insertBlocks ?? []).sort((a, b) => b.at - a.at)) content.blocks.splice(at, 0, block);
  for (const [path, v] of Object.entries(patch.set ?? {})) {
    const keys = path.replace(/\[(\d+)\]/g, ".$1").split(".");
    let o = content;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys.at(-1)] = v;
  }
  const doc = assemble(spec, content, readJSON(`data/lessons/${id}.json`, null));
  const p = problemsOf(doc, (L) => validateLesson(L, { course, sources: catalog }));
  if (p.errors.length) { console.error(p.errors.join("\n")); process.exit(1); }
  w.stages.editorial = { at: new Date().toISOString(), model: "hand", out: content };
  finish(w, doc, p, { verdict: "publish", summary: patch.note ?? "edited by hand", issues: [] }, { publish: (d) => writeJSON(`data/lessons/${id}.json`, { ...d, meta: { ...d.meta, review: patch.note ?? "edited by hand" } }) });
  reindex();
  process.exit(0);
}

// --print-prompt <id>: show a lesson's draft prompt (to read and improve it) and stop.
if (arg("--print-prompt")) { const sp = specs.get(arg("--print-prompt")); console.log(draftPrompt(sp, brief(sp.id))); process.exit(0); }

if (!DRY && !aiKey()) { console.error(`${AI_KEY_NAME} isn't set`); process.exit(1); }
ledger = DRY ? { left: () => Infinity, used: () => 0 } : openLedger(KIND === "club" ? "club" : "lessons");
const published = (path) => existsSync(P(path));
let todo = [];
const coreTodo = () => {
  const order = [...course.pilot, ...[...specs.keys()].filter((id) => !course.pilot.includes(id))];
  // Only lessons with a researched brief (learn/briefs) are written, in course order.
  return (ONLY.length ? ONLY : order.filter((id) => !published(`data/lessons/${id}.json`) && published(`learn/briefs/${id}.json`) && readJSON(workPath(id), {}).status !== "needs-work").slice(0, COUNT))
    .map((id) => specs.get(id)).filter(Boolean);
};
const referenceTodo = () => {
  const refs = manifest.entries.filter((e) => e.reference);
  return ONLY.length ? refs.filter((e) => ONLY.includes(e.reference) || ONLY.includes(e.id))
    : refs.filter((e) => !published(`data/reference/${e.reference}.json`)).slice(0, COUNT);
};
if (KIND === "course") { todo = coreTodo(); KIND = todo.length ? "core" : "reference"; if (KIND === "reference") todo = referenceTodo(); }
else if (KIND === "core") todo = coreTodo();
else if (KIND === "reference") todo = referenceTodo();
else if (KIND === "club") {
  todo = [DATE ?? readJSON("data/index.json").days[0].date];
} else { console.error(`unknown --kind ${KIND}`); process.exit(2); }

console.log(`${KIND}: ${todo.length} to write${DRY ? " (dry run)" : `; ${ledger.used()} of ${DAILY_CAP} requests used today`}`);
let failed = 0;
// A time budget, so a slow run stops between items and its work still gets committed (WRITE_MINUTES, default 55).
const deadline = Date.now() + Number(process.env.WRITE_MINUTES || 55) * 60_000;
for (const t of todo) {
  const label = t.id ?? t.reference ?? t;
  if (!DRY && Date.now() > deadline) { console.log(`stopping: time budget used; ${label} and later wait for the next run`); break; }
  console.log(`${label}: ${t.title ?? ""}`);
  if (DRY) continue;
  try {
    const doc = KIND === "core" ? await writeCore(t) : KIND === "reference" ? await writeReference(t) : await writeClub(t);
    if (!doc) failed++;
  } catch (e) {
    if (e instanceof Budget) { console.log(`stopping: ${e.message}`); break; }
    failed++;
    console.warn(`  ${label}: ${e.message}`);
  }
}
if (!DRY) { reindex(); console.log(`requests today: ${ledger.used()} of ${DAILY_CAP}`); }
if (failed) { console.log(`::warning title=Lessons::${failed} not published (see data/lessons/work/)`); }
