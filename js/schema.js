// The lesson formats (no DOM). Shared by the writer (scripts/lessons.mjs publishes only what
// passes), the tests and the app (which refuses a file that doesn't validate rather than drawing
// half a lesson).
//
// validateChapter(C, { curriculum, sources }) → { errors, warnings }: a lesson of learn/curriculum.json
//   (schema 2), a short chapter for a model builder. See the comment above validateChapter.
// validateLesson / validateReference / validateClub: the archived formats of December 2026 (Methods
//   notes in data/methods/, reference topics, journal clubs), still read by the app.

export const SCHEMA = 1;
export const TEMPLATES = ["flow", "bars", "table", "scatter", "histogram"];
export const FIXTURES = ["toy", "tiny-adata", "pbmc3k"];
export const KINDS = ["recall", "apply", "transfer", "critique", "diagnose"];
// Real data a diagram may draw (data/datasets/<file>.json → key), so a diagram can't invent observations.
export const DATASET_KEYS = { pbmc3k: ["libsize", "meanvar", "zeros"], simulations: ["noiseCeiling"] };
export const STATUS = ["established", "assumption", "empirical", "open"];

const str = (x) => typeof x === "string" && x.trim().length > 0;
const num = (x) => typeof x === "number" && Number.isFinite(x);
const words = (s) => String(s ?? "").replace(/\$\$[\s\S]*?\$\$/g, " x ").split(/\s+/).filter(Boolean).length;
const norm = (s) => String(s ?? "").toLowerCase().replace(/\$[^$]*\$/g, " ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
/** Word overlap of two texts (Jaccard over words of 3+ letters). */
export function overlap(a, b) {
  const A = new Set(norm(a)), B = new Set(norm(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}

/** The right answer is the single longest choice by 15% or more (it gives itself away). */
export function standsOut(choices, answer) {
  const lens = choices.map((c) => String(c).length), others = lens.filter((_, i) => i !== answer);
  return others.length > 0 && lens[answer] >= 1.15 * Math.max(...others);
}

/** Source ids (learn/sources.json) look like "squair2021" or "scvi-docs"; they belong in the sources list, not in text. */
let SOURCE_IDS = null;
export const setSourceIds = (ids) => { SOURCE_IDS = ids ? new RegExp(`\\b(${[...ids].map((x) => x.replace(/[-]/g, "\\-")).join("|")})\\b`) : null; };

/** Text a learner reads: no headings, no placeholders, balanced math, no source ids. */
export function textIssues(s, where, out) {
  if (SOURCE_IDS?.test(s)) out.push(`${where}: a source id in the text (${s.match(SOURCE_IDS)[0]}); name the study in words (Squair et al. 2021) or leave it to the sources list`);
  if (/^#{1,6} /m.test(s)) out.push(`${where}: no markdown headings in text`);
  if (/\b(TODO|TBD|lorem ipsum|\[citation needed\])\b/i.test(s)) out.push(`${where}: placeholder text`);
  const dollars = (String(s).replace(/\\\$/g, "").replace(/\$\$/g, "").match(/\$/g) ?? []).length;
  if (dollars % 2) out.push(`${where}: unbalanced $ math delimiters`);
  if (((String(s).match(/\$\$/g) ?? []).length) % 2) out.push(`${where}: unbalanced $$ display math`);
}

export function checkChoice(c, where, e, w, { needFeedback = true } = {}) {
  if (!c || typeof c !== "object") { e.push(`${where}: missing`); return; }
  if (!str(c.prompt)) e.push(`${where}.prompt: missing`);
  if (!Array.isArray(c.choices) || c.choices.length < 2 || c.choices.length > 5 || !c.choices.every(str)) e.push(`${where}.choices: 2–5 non-empty choices`);
  else {
    if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer >= c.choices.length) e.push(`${where}.answer: an index into choices`);
    if (new Set(c.choices.map((x) => x.trim().toLowerCase())).size !== c.choices.length) e.push(`${where}.choices: duplicates`);
    if (needFeedback && (!Array.isArray(c.feedbackByChoice) || c.feedbackByChoice.length !== c.choices.length || !c.feedbackByChoice.every(str)))
      e.push(`${where}.feedbackByChoice: one piece of feedback per choice`);
    if (Number.isInteger(c.answer) && c.choices.length > 2 && standsOut(c.choices, c.answer)) e.push(`${where}: the right choice is much longer than the others (${c.choices[c.answer].length} characters; the others have ${c.choices.filter((_, i) => i !== c.answer).map((x) => x.length).join(", ")}) and gives itself away; shorten it or lengthen another choice`);
  }
  for (const k of ["prompt", "misconception"]) if (str(c[k])) textIssues(c[k], `${where}.${k}`, e);
  (c.choices ?? []).forEach((x, i) => str(x) && textIssues(x, `${where}.choices[${i}]`, e));
  (c.feedbackByChoice ?? []).forEach((x, i) => str(x) && textIssues(x, `${where}.feedbackByChoice[${i}]`, e));
}

export const DATASETS = ["pbmc3k", "simulations"];
function checkTable(t, where, e) {
  if (t?.source != null && !DATASETS.some((d) => String(t.source).startsWith(d))) e.push(`${where}.source: real data comes from ${DATASETS.join(" or ")} (or mark the table illustrative)`);
  if (!t || !Array.isArray(t.columns) || t.columns.length < 2 || !t.columns.every((c) => typeof c === "string")) { e.push(`${where}.columns: at least 2 column names`); return; }
  if (!Array.isArray(t.rows) || !t.rows.length || !t.rows.every((r) => Array.isArray(r) && r.length === t.columns.length && r.every((x) => typeof x === "string" || num(x))))
    e.push(`${where}.rows: rows of ${t.columns.length} cells (text or numbers)`);
}

export function checkDiagram(b, where, e) {
  if (!TEMPLATES.includes(b.template)) { e.push(`${where}.template: one of ${TEMPLATES.join(", ")}`); return; }
  if (!str(b.caption)) e.push(`${where}.caption: missing`);
  if (!str(b.alt)) e.push(`${where}.alt: missing (a text alternative)`);
  const d = b.data ?? {};
  if (b.template === "flow") {
    if (!Array.isArray(d.steps) || d.steps.length < 2 || d.steps.length > 7 || !d.steps.every((s) => str(s.label) && str(s.detail))) e.push(`${where}.data.steps: 2–7 steps with label and detail`);
  } else if (b.template === "bars") {
    const n = d.categories?.length;
    if (!Array.isArray(d.categories) || n < 1 || n > 12 || !d.categories.every(str)) e.push(`${where}.data.categories: 1–12 labels`);
    if (!Array.isArray(d.series) || !d.series.length || d.series.length > 4 || !d.series.every((s) => str(s.label) && Array.isArray(s.values) && s.values.length === n && s.values.every(num)))
      e.push(`${where}.data.series: 1–4 series with one number per category`);
  } else if (b.template === "table") checkTable(d, `${where}.data`, e);
  else {
    const keys = DATASET_KEYS[d.dataset];
    if (!keys || !keys.includes(d.key)) e.push(`${where}.data: a dataset key from ${JSON.stringify(DATASET_KEYS)}`);
  }
}

function checkSteps(steps, where, e, scope) {
  if (!Array.isArray(steps)) { e.push(`${where}: missing`); return; }
  steps.forEach((s, i) => {
    if (!str(s?.text)) e.push(`${where}[${i}].text: missing`);
    else textIssues(s.text, `${where}[${i}].text`, e);
    if (s?.expr != null && (!str(s.expr) || !num(s.value))) e.push(`${where}[${i}]: an expr needs a numeric value`);
    if (s?.name != null && !/^[A-Za-z_]\w*$/.test(s.name)) e.push(`${where}[${i}].name: an identifier`);
    if (s?.name && scope) scope.add(s.name);
  });
}

function checkInputs(inputs, where, e) {
  if (inputs == null) return;
  if (typeof inputs !== "object" || Array.isArray(inputs) || !Object.entries(inputs).every(([k, v]) => /^[A-Za-z_]\w*$/.test(k) && num(v))) e.push(`${where}: { name: number }`);
}

function checkBlock(b, where, e, w) {
  switch (b?.type) {
    case "explanation":
      if (!str(b.text)) e.push(`${where}.text: missing`); else textIssues(b.text, `${where}.text`, e);
      if (b.status != null && !STATUS.includes(b.status)) e.push(`${where}.status: one of ${STATUS.join(", ")}`);
      if (b.terms != null && (!Array.isArray(b.terms) || !b.terms.every(str))) e.push(`${where}.terms: a list of terms`);
      break;
    case "diagram": checkDiagram(b, where, e); break;
    case "check": checkChoice(b, where, e, w); break;
    case "workedExample":
      checkInputs(b.inputs, `${where}.inputs`, e);
      if (!Array.isArray(b.steps) || b.steps.length < 2) e.push(`${where}.steps: at least 2`);
      checkSteps(b.steps, `${where}.steps`, e);
      if (!str(b.result)) e.push(`${where}.result: missing`);
      if (!str(b.interpretation)) e.push(`${where}.interpretation: missing`);
      if (!["illustrative", ...DATASETS].includes(b.dataset)) e.push(`${where}.dataset: "illustrative", ${DATASETS.join(" or ")}`);
      break;
    case "fadedExample":
      if (!str(b.prompt)) e.push(`${where}.prompt: missing`);
      checkInputs(b.inputs, `${where}.inputs`, e);
      checkSteps(b.suppliedSteps ?? [], `${where}.suppliedSteps`, e);
      if (!Array.isArray(b.missingSteps) || !b.missingSteps.length) e.push(`${where}.missingSteps: at least 1`);
      else b.missingSteps.forEach((m, i) => {
        if (!str(m.prompt)) e.push(`${where}.missingSteps[${i}].prompt: missing`);
        if (!str(m.expr) || !num(m.answer)) e.push(`${where}.missingSteps[${i}]: expr and a numeric answer`);
        if (m.tolerance != null && !(num(m.tolerance) && m.tolerance > 0 && m.tolerance < 0.5)) e.push(`${where}.missingSteps[${i}].tolerance: a relative tolerance below 0.5`);
      });
      if (!Array.isArray(b.hints) || !b.hints.length || !b.hints.every(str)) e.push(`${where}.hints: at least 1`);
      if (!str(b.solution)) e.push(`${where}.solution: missing`);
      if (b.followUp) checkChoice(b.followUp, `${where}.followUp`, e, w);
      break;
    case "code":
      if (b.language !== "python") e.push(`${where}.language: python`);
      if (!FIXTURES.includes(b.fixture)) e.push(`${where}.fixture: one of ${FIXTURES.join(", ")}`);
      if (!str(b.source) || b.source.length > 1800) e.push(`${where}.source: 1–1800 characters`);
      if (!str(b.assumptions)) e.push(`${where}.assumptions: missing`);
      if (b.explain != null && (!Array.isArray(b.explain) || !b.explain.every(str))) e.push(`${where}.explain: a list of notes`);
      break;
    default: e.push(`${where}.type: unknown block type ${JSON.stringify(b?.type)}`);
  }
}

export function checkSources(list, where, e, catalog) {
  if (!Array.isArray(list) || !list.length) { e.push(`${where}: at least 1 source`); return; }
  list.forEach((s, i) => {
    if (!str(s?.id) || !str(s?.title) || !/^https?:\/\//.test(s?.url ?? "")) e.push(`${where}[${i}]: id, title and an http(s) url`);
    else if (catalog && !catalog.has(s.id)) e.push(`${where}[${i}]: ${s.id} isn't in learn/sources.json`);
    else if (catalog && catalog.get(s.id).url !== s.url) e.push(`${where}[${i}]: url differs from learn/sources.json`);
  });
}

export function checkGlossary(list, where, e, min) {
  if (!Array.isArray(list) || list.length < min || !list.every((g) => str(g?.term) && str(g?.definition))) e.push(`${where}: at least ${min} terms with definitions`);
}

function checkReviewItems(items, L, e, w, inlinePrompts) {
  if (!Array.isArray(items) || items.length < 4) { e.push("reviewItems: at least 4"); return; }
  const ids = new Set();
  items.forEach((it, i) => {
    const where = `reviewItems[${i}]`;
    if (!str(it?.id) || !it.id.startsWith(`${L.id}:`)) e.push(`${where}.id: "${L.id}:<name>"`);
    else if (ids.has(it.id)) e.push(`${where}.id: duplicate`);
    ids.add(it?.id);
    if (!L.skills?.includes(it?.skill)) e.push(`${where}.skill: one of the lesson's skills`);
    if (!KINDS.includes(it?.kind)) e.push(`${where}.kind: one of ${KINDS.join(", ")}`);
    if (![1, 2, 3].includes(it?.difficulty)) e.push(`${where}.difficulty: 1, 2 or 3`);
    if (it?.choices) checkChoice(it, where, e, w, { needFeedback: false });
    else {
      if (!str(it?.prompt)) e.push(`${where}.prompt: missing`);
      if (!str(it?.answer)) e.push(`${where}.answer: missing (open items reveal a reference answer)`);
    }
    if (!str(it?.explanation)) e.push(`${where}.explanation: missing`);
    for (const p of inlinePrompts) if (str(it?.prompt) && overlap(it.prompt, p) > 0.7) e.push(`${where}: repeats an inline check; review items must be new questions`);
  });
  for (const s of L.skills ?? []) {
    const mine = items.filter((it) => it?.skill === s);
    if (mine.length < 3) e.push(`reviewItems: at least 3 items for skill ${s}`);
    if (new Set(mine.map((it) => it.kind)).size < 2) e.push(`reviewItems: at least 2 kinds of item for skill ${s}`);
  }
  if (!items.some((it) => it?.kind === "transfer")) e.push("reviewItems: at least one transfer item");
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++)
    if (str(items[i]?.prompt) && overlap(items[i].prompt, items[j]?.prompt) > 0.8) w.push(`reviewItems[${i}] and [${j}] are nearly the same question`);
}

/** Validates a lesson of the December 2026 course (now a Methods note). `course` (learn/archive/course.json) and `sources` (learn/sources.json) make the checks stricter. */
export function validateLesson(L, { course = null, sources = null } = {}) {
  const e = [], w = [];
  if (!L || typeof L !== "object") return { errors: ["not an object"], warnings: [] };
  if (L.schema !== SCHEMA) e.push(`schema: ${SCHEMA}`);
  for (const k of ["id", "title", "question", "objective"]) if (!str(L[k])) e.push(`${k}: missing`);
  if (!Number.isInteger(L.version) || L.version < 1) e.push("version: a positive integer");
  if (!Number.isInteger(L.minutes) || L.minutes < 4 || L.minutes > 15) e.push("minutes: 4–15");
  const spec = course?.units?.flatMap((u) => u.lessons).find((l) => l.id === L.id);
  if (course && !spec) e.push(`id: ${L.id} isn't in the course`);
  const skills = new Set(course?.skills?.map((s) => s.id) ?? []);
  if (!Array.isArray(L.skills) || !L.skills.length) e.push("skills: at least 1");
  else if (course) {
    for (const s of L.skills) if (!skills.has(s)) e.push(`skills: unknown skill ${s}`);
    for (const s of spec?.skills ?? []) if (!L.skills.includes(s)) e.push(`skills: must include ${s} (from the lesson spec)`);
  }
  if (!Array.isArray(L.prerequisites)) e.push("prerequisites: a list");
  else if (course) {
    const ids = new Set(course.units.flatMap((u) => u.lessons.map((l) => l.id)));
    for (const p of L.prerequisites) if (!ids.has(p)) e.push(`prerequisites: unknown lesson ${p}`);
  }

  // Opening: a scenario, optional data, and a prediction to commit to before reading.
  const o = L.opening;
  if (!o || !str(o.scenario)) e.push("opening.scenario: missing");
  else {
    textIssues(o.scenario, "opening.scenario", e);
    if (o.data) {
      checkTable(o.data, "opening.data", e);
      if (o.data.illustrative !== true && !str(o.data.source)) e.push("opening.data: label it illustrative: true, or give its source");
    }
    checkChoice(o.prediction, "opening.prediction", e, w);
  }

  // Blocks: the teaching sequence.
  const blocks = Array.isArray(L.blocks) ? L.blocks : [];
  if (!blocks.length) e.push("blocks: missing");
  blocks.forEach((b, i) => checkBlock(b, `blocks[${i}]`, e, w));
  const core = blocks.filter((b) => !b.deep);
  const type = (t) => core.filter((b) => b.type === t);
  if (type("explanation").length < 2) e.push("blocks: at least 2 explanations outside the deeper material");
  if (type("diagram").length < 1) e.push("blocks: at least 1 diagram");
  if (type("check").length < 1) e.push("blocks: at least 1 check");
  if (type("workedExample").length !== 1) e.push("blocks: exactly 1 worked example outside the deeper material");
  if (type("fadedExample").length !== 1) e.push("blocks: exactly 1 faded example outside the deeper material");
  const at = (t) => blocks.findIndex((b) => b.type === t && !b.deep);
  if (at("workedExample") >= 0 && at("explanation") > at("workedExample")) e.push("blocks: explain before the worked example");
  if (at("fadedExample") >= 0 && at("fadedExample") < at("workedExample")) e.push("blocks: the faded example comes after the worked example");
  const n = type("explanation").reduce((s, b) => s + words(b.text), 0);
  if (n < 320 || n > 900) e.push(`blocks: ${n} words of required explanation (320–900; aim for 350–650)`);
  else if (n < 350 || n > 650) w.push(`blocks: ${n} words of required explanation (aim for 350–650)`);

  // Transfer, application, explain-back.
  const t = L.transfer;
  if (!t || !str(t.scenario) || !str(t.task)) e.push("transfer: scenario and task");
  else if (t.choices) checkChoice({ prompt: t.task, ...t }, "transfer", e, w);
  else if (!str(t.answer)) e.push("transfer.answer: missing");
  if (t && (!Array.isArray(t.rubric) || t.rubric.length < 2 || !t.rubric.every(str))) e.push("transfer.rubric: at least 2 points");
  const a = L.applyToWork;
  if (!a || !str(a.prompt) || !str(a.suggestedCheck) || !str(a.expectedObservation)) e.push("applyToWork: prompt, suggestedCheck, expectedObservation");
  if (a && (!Array.isArray(a.options) || a.options.length < 2 || !a.options.every(str))) e.push("applyToWork.options: at least 2 questions to ask of your own data");
  if (a && (!Array.isArray(a.caveats) || !a.caveats.every(str))) e.push("applyToWork.caveats: a list");
  const tb = L.teachBack;
  if (!tb || !str(tb.prompt) || !str(tb.referenceAnswer)) e.push("teachBack: prompt and referenceAnswer");
  if (tb && (!Array.isArray(tb.essentialPoints) || tb.essentialPoints.length < 2 || tb.essentialPoints.length > 5)) e.push("teachBack.essentialPoints: 2–5");

  const inline = [o?.prediction?.prompt, ...blocks.filter((b) => b.type === "check").map((b) => b.prompt), t?.task].filter(str);
  checkReviewItems(L.reviewItems, L, e, w, inline);
  checkGlossary(L.glossary, "glossary", e, 3);
  checkSources(L.sources, "sources", e, sources);
  if (L.paperLinks != null && (!Array.isArray(L.paperLinks) || !L.paperLinks.every((p) => str(p?.concept) && str(p?.evidenceQuestion)))) e.push("paperLinks: concept and evidenceQuestion");
  if (!Array.isArray(L.paperLinks) || !L.paperLinks.length) e.push("paperLinks: at least 1 evidence question to ask of a paper");
  return { errors: e, warnings: w };
}

// ---------------------------------------------------------------- chapters (schema 2)

export const CHAPTER = 2;
export const CHAPTER_TEMPLATES = ["flow", "bars", "table"];
export const SOURCE_ROLES = ["textbook", "landmark", "review", "frontier", "resource"];
export const QUIZ_KINDS = ["recall", "apply", "transfer"];
const CHAPTER_BLOCKS = ["text", "diagram", "check", "experiment", "code"];

/** Words a learner reads in a chapter: the narrative (hook, text, experiments) and the whole. */
export function chapterWords(C) {
  const blocks = (C?.sections ?? []).flatMap((s) => s?.blocks ?? []);
  const narrative = words(C?.hook) + blocks.reduce((n, b) => n + (b?.type === "text" ? words(b.text)
    : b?.type === "experiment" ? words([b.question, b.design, b.result, b.logic].join(" ")) : 0), 0);
  const m = C?.models ?? {};
  const models = words(m.process) + words(m.design) + (m.biases ?? []).reduce((n, x) => n + words(`${x?.name} ${x?.why}`), 0)
    + (m.tools ?? []).reduce((n, x) => n + words(`${x?.name} ${x?.how} ${x?.breaks}`), 0);
  const ideas = (C?.ideas ?? []).reduce((n, x) => n + words(`${x?.title} ${x?.idea} ${x?.test} ${x?.risk ?? ""}`), 0);
  return { narrative, models, ideas, total: narrative + models + ideas };
}

/** Reading time: about 190 words a minute for dense text, plus half a minute per question in the text; 8–15. */
export const chapterMinutes = (C) => {
  const checks = (C?.sections ?? []).flatMap((s) => s?.blocks ?? []).filter((b) => b?.type === "check").length;
  return Math.max(8, Math.min(15, Math.round(chapterWords(C).total / 190 + checks * 0.5)));
};

function checkChapterDiagram(b, where, e, sourceIds) {
  if (!CHAPTER_TEMPLATES.includes(b.template)) { e.push(`${where}.template: one of ${CHAPTER_TEMPLATES.join(", ")}`); return; }
  checkDiagram(b, where, e);
  if (b.template === "table") {
    const d = b.data ?? {};
    if (d.source != null) e.push(`${where}.data.source: in a chapter, give "sourceId" (a source of this lesson) for quoted numbers, or "illustrative": true`);
    if (d.illustrative !== true && !sourceIds.has(d.sourceId)) e.push(`${where}.data: numbers are "illustrative": true, or quoted from a source of this lesson ("sourceId")`);
  }
  if (b.template === "bars" && b.data?.illustrative !== true && !sourceIds.has(b.data?.sourceId)) e.push(`${where}.data: bars are "illustrative": true, or quoted from a source of this lesson ("sourceId")`);
}

/**
 * Validates a chapter (schema 2). The fields:
 *   id, version, track ("bio"|"ml"), unit, title, minutes (8–15), question, hook
 *   sections [{ heading, blocks }] (3–7); blocks: text { text } · diagram { template flow|bars|table, data, caption, alt }
 *     · check { kind predict|concept, prompt, choices, answer, feedbackByChoice, misconception? } (2–3 in all)
 *     · experiment { title, source, question, design, result, logic } (at least 1: the landmark experiment or paper)
 *     · code { language: "python", source, explain?, note } (optional)
 *   models { process, biases [{ name, why }] 2–5, tools [{ name, how, breaks }] 2–4, design }: what this means for models
 *   ideas [{ title, idea, test, risk? }] 2–3: open problems and idea seeds, each with the data or test that would show it works
 *   recap [3–5] · quiz [3–5 choice questions with kind recall|apply|transfer] · reviewItems [4–6, ids "<id>:r<n>"]
 *   glossary [{ term, definition }] 3–12 · sources [{ id, title, url, locator, role }] (verified catalogue ids)
 * `curriculum` (learn/curriculum.json plus extras) and `sources` (learn/sources.json as a Map) make it stricter.
 */
export function validateChapter(C, { curriculum = null, sources = null } = {}) {
  const e = [], w = [];
  if (!C || typeof C !== "object") return { errors: ["not an object"], warnings: [] };
  if (C.schema !== CHAPTER) e.push(`schema: ${CHAPTER}`);
  if (C.kind !== "chapter") e.push('kind: "chapter"');
  for (const k of ["id", "title", "question", "hook", "unit"]) if (!str(C[k])) e.push(`${k}: missing`);
  if (!["bio", "ml"].includes(C.track)) e.push('track: "bio" or "ml"');
  if (!Number.isInteger(C.version) || C.version < 1) e.push("version: a positive integer");
  if (!Number.isInteger(C.minutes) || C.minutes < 8 || C.minutes > 15) e.push("minutes: 8–15");
  if (curriculum) {
    const t = curriculum.tracks?.find((x) => x.id === C.track);
    const u = t?.units?.find((x) => x.id === C.unit);
    if (!u) e.push(`unit: ${C.unit} isn't a ${C.track} unit of the curriculum`);
    else if (!u.lessons.some((l) => l.id === C.id)) e.push(`id: ${C.id} isn't a lesson of ${C.unit}`);
  }
  if (str(C.hook)) textIssues(C.hook, "hook", e);
  if (str(C.question)) textIssues(C.question, "question", e);

  const sourceIds = new Set((Array.isArray(C.sources) ? C.sources : []).map((s) => s?.id).filter(Boolean));
  const sections = Array.isArray(C.sections) ? C.sections : [];
  if (sections.length < 3 || sections.length > 7) e.push("sections: 3–7");
  let checks = 0, experiments = 0;
  const inlinePrompts = [];
  sections.forEach((s, i) => {
    const where = `sections[${i}]`;
    if (!str(s?.heading)) e.push(`${where}.heading: missing`);
    else if (s.heading.length > 90) e.push(`${where}.heading: under 90 characters`);
    const blocks = Array.isArray(s?.blocks) ? s.blocks : [];
    if (!blocks.length) e.push(`${where}.blocks: missing`);
    if (!blocks.some((b) => b?.type === "text")) e.push(`${where}: at least one text block`);
    blocks.forEach((b, j) => {
      const at = `${where}.blocks[${j}]`;
      if (!CHAPTER_BLOCKS.includes(b?.type)) { e.push(`${at}.type: one of ${CHAPTER_BLOCKS.join(", ")}`); return; }
      if (b.type === "text") { if (!str(b.text)) e.push(`${at}.text: missing`); else textIssues(b.text, `${at}.text`, e); }
      else if (b.type === "diagram") checkChapterDiagram(b, at, e, sourceIds);
      else if (b.type === "check") {
        checks++;
        if (!["predict", "concept"].includes(b.kind)) e.push(`${at}.kind: "predict" or "concept"`);
        checkChoice(b, at, e, w);
        if (Array.isArray(b.choices) && b.choices.length < 3) e.push(`${at}.choices: 3–4`);
        if (str(b.prompt)) inlinePrompts.push(b.prompt);
      } else if (b.type === "experiment") {
        experiments++;
        for (const k of ["title", "question", "design", "result", "logic"]) { if (!str(b[k])) e.push(`${at}.${k}: missing`); else textIssues(b[k], `${at}.${k}`, e); }
        if (!sourceIds.has(b.source)) e.push(`${at}.source: one of this lesson's sources (the paper the experiment comes from)`);
      } else if (b.type === "code") {
        if (b.language !== "python") e.push(`${at}.language: python`);
        if (!str(b.source) || b.source.length > 1800) e.push(`${at}.source: 1–1800 characters`);
        if (!str(b.note)) e.push(`${at}.note: what the code shows and what it assumes`);
        if (b.explain != null && (!Array.isArray(b.explain) || !b.explain.every(str))) e.push(`${at}.explain: a list of notes`);
      }
    });
  });
  if (checks < 2 || checks > 3) e.push(`sections: ${checks} checks in the text (2–3)`);
  if (!experiments) e.push("sections: at least 1 experiment block (the landmark experiment or paper, with its logic)");

  // What this means for models.
  const m = C.models;
  if (!m || typeof m !== "object") e.push("models: missing");
  else {
    for (const k of ["process", "design"]) { if (!str(m[k])) e.push(`models.${k}: missing`); else textIssues(m[k], `models.${k}`, e); }
    if (!Array.isArray(m.biases) || m.biases.length < 2 || m.biases.length > 5 || !m.biases.every((x) => str(x?.name) && str(x?.why))) e.push("models.biases: 2–5 { name, why }");
    if (!Array.isArray(m.tools) || m.tools.length < 2 || m.tools.length > 4 || !m.tools.every((x) => str(x?.name) && str(x?.how) && str(x?.breaks))) e.push("models.tools: 2–4 { name, how, breaks }");
    for (const [k, list] of [["biases", m.biases], ["tools", m.tools]]) (Array.isArray(list) ? list : []).forEach((x, i) => Object.entries(x ?? {}).forEach(([f, v]) => str(v) && textIssues(v, `models.${k}[${i}].${f}`, e)));
  }

  // Open problems and idea seeds.
  if (!Array.isArray(C.ideas) || C.ideas.length < 2 || C.ideas.length > 3) e.push("ideas: 2–3");
  else C.ideas.forEach((x, i) => {
    for (const k of ["title", "idea", "test"]) { if (!str(x?.[k])) e.push(`ideas[${i}].${k}: missing`); else textIssues(x[k], `ideas[${i}].${k}`, e); }
    if (x?.risk != null && !str(x.risk)) e.push(`ideas[${i}].risk: text or absent`);
  });

  // Recap, quiz and spaced review.
  if (!Array.isArray(C.recap) || C.recap.length < 3 || C.recap.length > 5 || !C.recap.every(str)) e.push("recap: 3–5 takeaways");
  else C.recap.forEach((x, i) => textIssues(x, `recap[${i}]`, e));
  const quiz = Array.isArray(C.quiz) ? C.quiz : [];
  if (quiz.length < 3 || quiz.length > 5) e.push("quiz: 3–5 questions");
  quiz.forEach((q, i) => {
    checkChoice(q, `quiz[${i}]`, e, w);
    if (!QUIZ_KINDS.includes(q?.kind)) e.push(`quiz[${i}].kind: one of ${QUIZ_KINDS.join(", ")}`);
    for (const p of inlinePrompts) if (str(q?.prompt) && overlap(q.prompt, p) > 0.7) e.push(`quiz[${i}]: repeats a check from the text`);
  });
  if (quiz.length && !quiz.some((q) => q?.kind === "transfer" || q?.kind === "apply")) e.push("quiz: at least one apply or transfer question (an unfamiliar case)");
  const items = Array.isArray(C.reviewItems) ? C.reviewItems : [];
  if (items.length < 4 || items.length > 6) e.push("reviewItems: 4–6");
  const ids = new Set();
  items.forEach((it, i) => {
    const where = `reviewItems[${i}]`;
    if (!str(it?.id) || !it.id.startsWith(`${C.id}:`)) e.push(`${where}.id: "${C.id}:<name>"`);
    else if (ids.has(it.id)) e.push(`${where}.id: duplicate`);
    ids.add(it?.id);
    if (!KINDS.includes(it?.kind)) e.push(`${where}.kind: one of ${KINDS.join(", ")}`);
    if (it?.choices) checkChoice(it, where, e, w);
    else {
      if (!str(it?.prompt)) e.push(`${where}.prompt: missing`); else textIssues(it.prompt, `${where}.prompt`, e);
      if (!str(it?.answer)) e.push(`${where}.answer: missing (open items reveal a reference answer)`);
    }
    if (!str(it?.explanation)) e.push(`${where}.explanation: missing`);
    for (const p of [...inlinePrompts, ...quiz.map((q) => q?.prompt).filter(str)]) if (str(it?.prompt) && overlap(it.prompt, p) > 0.7) e.push(`${where}: repeats a question from the lesson; review prompts must be new`);
  });
  if (items.length && new Set(items.map((it) => it?.kind)).size < 2) e.push("reviewItems: at least 2 kinds");

  checkGlossary(C.glossary, "glossary", e, 3);
  if (Array.isArray(C.glossary) && C.glossary.length > 12) e.push("glossary: at most 12 terms");
  checkSources(C.sources, "sources", e, sources);
  if (Array.isArray(C.sources)) {
    C.sources.forEach((s, i) => { if (!SOURCE_ROLES.includes(s?.role)) e.push(`sources[${i}].role: one of ${SOURCE_ROLES.join(", ")}`); });
    if (C.sources.length < 2) e.push("sources: at least 2");
    if (!C.sources.some((s) => ["landmark", "review", "frontier"].includes(s?.role))) e.push("sources: at least one landmark paper, review or frontier paper");
  }
  if (C.related != null && (!Array.isArray(C.related) || !C.related.every(str))) e.push("related: a list of lesson ids");

  const n = chapterWords(C);
  if (n.narrative < 900 || n.narrative > 2400) e.push(`words: ${n.narrative} words of narrative (hook, text, experiments; 900–2400)`);
  if (n.models < 220) e.push(`words: ${n.models} words in "What this means for models" (at least 220)`);
  if (n.total > 3400) e.push(`words: ${n.total} in all (at most 3400; 8–15 minutes)`);
  if (Number.isInteger(C.minutes) && Math.abs(C.minutes - chapterMinutes(C)) > 2) w.push(`minutes: ${C.minutes}, but the text reads in about ${chapterMinutes(C)}`);
  return { errors: e, warnings: w };
}

/** Validates a reference topic: shorter (a mechanism, a worked example, a check, a glossary). */
export function validateReference(R, { sources = null, course = null } = {}) {
  const e = [], w = [];
  if (!R || typeof R !== "object") return { errors: ["not an object"], warnings: [] };
  if (R.schema !== SCHEMA) e.push(`schema: ${SCHEMA}`);
  if (R.kind !== "reference") e.push('kind: "reference"');
  for (const k of ["id", "title", "summary", "from"]) if (!str(R[k])) e.push(`${k}: missing`);
  if (!/^ref-/.test(R.id ?? "")) e.push("id: ref-…");
  const blocks = Array.isArray(R.blocks) ? R.blocks : [];
  blocks.forEach((b, i) => checkBlock(b, `blocks[${i}]`, e, w));
  const count = (t) => blocks.filter((b) => b.type === t).length;
  if (count("explanation") < 1 || count("explanation") > 3) e.push("blocks: 1–3 explanations");
  if (count("workedExample") !== 1) e.push("blocks: exactly 1 worked example");
  if (count("check") < 1) e.push("blocks: at least 1 check");
  if (count("fadedExample")) e.push("blocks: no faded example in a reference topic");
  const n = blocks.filter((b) => b.type === "explanation").reduce((s, b) => s + words(b.text), 0);
  if (n < 120 || n > 520) e.push(`blocks: ${n} words of explanation (120–520)`);
  checkGlossary(R.glossary, "glossary", e, 2);
  checkSources(R.sources, "sources", e, sources);
  if (R.related != null && course) {
    const ids = new Set(course.units.flatMap((u) => u.lessons.map((l) => l.id)));
    for (const r of R.related) if (!ids.has(r)) e.push(`related: unknown lesson ${r}`);
  }
  return { errors: e, warnings: w };
}

/** Validates a journal-club session (paper first: predict, inspect the evidence, learn, critique, verdict). */
export function validateClub(C, { course = null } = {}) {
  const e = [], w = [];
  if (!C || typeof C !== "object") return { errors: ["not an object"], warnings: [] };
  if (C.schema !== SCHEMA) e.push(`schema: ${SCHEMA}`);
  if (C.kind !== "club") e.push('kind: "club"');
  for (const k of ["id", "researchQuestion", "paperHref"]) if (!str(C[k])) e.push(`${k}: missing`);
  if (!C.paper || !str(C.paper.title)) e.push("paper.title: missing");
  const sd = C.studyDesign;
  if (!sd || !["population", "assay", "intervention", "outcome"].every((k) => str(sd[k]))) e.push("studyDesign: population, assay, intervention, outcome");
  checkChoice(C.prediction, "prediction", e, w);
  const ev = C.evidence;
  if (!ev || !str(ev.observation) || !str(ev.figureRef) || !str(ev.metric)) e.push("evidence: observation, figureRef, metric");
  else checkChoice(ev.question, "evidence.question", e, w);
  const cp = C.conceptPrimer;
  if (!cp || !str(cp.text)) e.push("conceptPrimer.text: missing");
  else {
    textIssues(cp.text, "conceptPrimer.text", e);
    const n = words(cp.text);
    if (n < 80 || n > 380) e.push(`conceptPrimer.text: ${n} words (80–380)`);
    if (course && cp.lesson && !course.units.some((u) => u.lessons.some((l) => l.id === cp.lesson))) e.push(`conceptPrimer.lesson: unknown lesson ${cp.lesson}`);
  }
  const cr = C.critique;
  if (!cr || !str(cr.claim)) e.push("critique.claim: missing");
  else {
    checkChoice(cr.question, "critique.question", e, w);
    if (!Array.isArray(cr.alternatives) || cr.alternatives.length < 2) e.push("critique.alternatives: at least 2");
    if (!Array.isArray(cr.missingEvidence) || !cr.missingEvidence.length) e.push("critique.missingEvidence: at least 1");
  }
  const v = C.verdict;
  if (!v || !str(v.prompt) || !str(v.workedAnswer) || !Array.isArray(v.rubric) || v.rubric.length < 2) e.push("verdict: prompt, workedAnswer and a rubric of 2+");
  if (!Array.isArray(C.challenge) || !C.challenge.length || !C.challenge.every((q) => str(q?.question) && str(q?.answer) && str(q?.explanation)))
    e.push("challenge: at least 1 question with answer and explanation (the reader's evidence challenge)");
  return { errors: e, warnings: w };
}
