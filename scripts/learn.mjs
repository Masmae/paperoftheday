// Learn: writes the next lessons of each track (learn/curriculum.json) a few steps ahead of
// your progress (data/me.json → learn.<track>.done), into data/learn/<lesson-id>.json: the next
// few from the first unfinished lesson, and the few after each finished one, never the whole gap
// up to a lesson finished far ahead. Lessons opened from a paper are written on demand (--only).
//
//   node scripts/learn.mjs [--dry-run] [--only bio-001]
//   node scripts/learn.mjs --extend bio-u05      add 3 more advanced lessons (outlines) to a unit
//   node scripts/learn.mjs --rewrite [all]       rewrite written lessons not yet by the first model in MODELS (or all)
//
// Uses a Gemini Flash model (GEMINI_API_KEY). Each lesson ≈ 6–9K tokens.
// The daily run also rewrites up to 2 older quizzes whose right answers give themselves away by length.
// On-demand runs that fail say so in the file the app is waiting for (data/learn/<id>.json with
// status "failed", or extras.json → failures), then exit non-zero.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { quizBalanced, shuffleQuiz } from "./lib/quiz.mjs";
import { lessonsToWrite } from "./lib/learnplan.mjs";
import { AI_URL, AI_KEY_NAME, aiKey, aiHeaders, apiError, MATH_RULES } from "./lib/papers.mjs";
import { tidyAll } from "../js/math.js";

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/learn/", ROOT);
const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const EXTEND = args.includes("--extend") ? args[args.indexOf("--extend") + 1] : null;
const REWRITE = args.includes("--rewrite") ? (args[args.indexOf("--rewrite") + 1] === "all" ? "all" : "old") : null;
const AHEAD = 3;                 // lessons ready from your place in the course, and after each finished one (lib/learnplan.mjs)
const MAX_PER_RUN = 4;           // per track, so a long break doesn't burn tokens in one go
const REQUIZ_PER_RUN = 2;        // older quizzes rebalanced per daily run
// First that writes a complete lesson wins: writing quality and accuracy matter most here, so the
// newest Flash first, Flash-Lite last.
const MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"];
// Some thinking plans the lesson better; too much can spend the whole budget before answering.
// If the API rejects the field, send a plain request.
const VARIANTS = [
  { label: "medium thinking", extra: { reasoning_effort: "medium" } },
  { label: "plain", extra: {} },
];

const curriculum = JSON.parse(readFileSync(new URL("learn/curriculum.json", ROOT), "utf8"));
// Lessons added later to a unit ("+ Add more advanced lessons" in the app): data/learn/extras.json
// = { units: { "<unit id>": [{ id, title, focus, added }] } }, appended to the end of their unit.
const extrasUrl = new URL("data/learn/extras.json", ROOT);
const extras = existsSync(extrasUrl) ? JSON.parse(readFileSync(extrasUrl, "utf8")) : { units: {} };
for (const t of curriculum.tracks) for (const u of t.units) u.lessons.push(...(extras.units[u.id] ?? []).map((l) => ({ ...l, extra: true })));
const me = (() => { try { return JSON.parse(readFileSync(new URL("data/me.json", ROOT), "utf8")); } catch { return {}; } })();
mkdirSync(OUT, { recursive: true });
const indexUrl = new URL("index.json", OUT);
// The index is rebuilt from the lesson files, so lessons written on demand (ondemand.yml, which
// only adds its one file) are picked up and the two workflows never edit the same file.
const index = { lessons: {} };
for (const f of readdirSync(OUT)) {
  const m = f.match(/^((?:bio|ml)-(?:\d{3}|u\d{2}-x\d{2}))\.json$/);
  if (!m) continue;
  try {
    const l = JSON.parse(readFileSync(new URL(f, OUT), "utf8"));
    if (l.status !== "failed") index.lessons[m[1]] = l.created ?? "";    // a failed on-demand try isn't a lesson
  } catch { /* skip a broken file */ }
}
if (!ONLY && !EXTEND && !DRY) writeFileSync(indexUrl, JSON.stringify(index, null, 1));

const LEARNER = `The learner has a computer science degree and has passed advanced CS and machine-learning courses (linear algebra, probability, optimization, classic ML, deep learning). They have worked for a few years in bioinformatics, applying AI to transcriptomics and multiomics, so they know biology concepts loosely but never studied biology systematically.`;
const STYLE = {
  bio: `Teach biology systematically and precisely, like an excellent textbook chapter compressed for a sharp reader: mechanisms, not just vocabulary. Define every term the first time. Give concrete numbers and examples (sizes, rates, counts, named genes/proteins). Where natural, use analogies to computing, but never at the cost of accuracy. End sections by connecting to what this looks like in omics data when relevant.`,
  ml: `Teach at research level: skip basics the learner knows. Be mathematically precise: write the math in LaTeX, e.g. $\\mathrm{softmax}(QK^\\top/\\sqrt{d})V$, $\\nabla_\\theta \\mathcal{L}$, $p(x \\mid z)$, and give the central equations on their own lines. Explain why methods work, their assumptions, failure modes and trade-offs, and name the key papers (authors, year) in prose. Connect to biological applications (single-cell, spatial, proteins, genomics) where it fits.`,
};

function prompt(track, unit, lesson, prev, next) {
  return `${LEARNER}

${STYLE[track.id]}

Write one lesson (about 1000-1400 words of body text) for the course "${track.title}".
Unit: ${unit.title}
Lesson: ${lesson.title}
What it must cover: ${lesson.focus}
${prev.length ? `Already covered in earlier lessons (build on these, don't repeat): ${prev.join("; ")}` : "This is the first lesson of the course."}
${next ? `The next lesson will be: ${next}` : ""}

Write like the best textbook authors: open the first section with why this topic matters (a concrete question or puzzle, not a platitude), build intuition before formalism, and include at least one worked example or real case (a named gene, protein, dataset, model or experiment) carried through in detail. Prefer clear, vivid prose over lists; use bullets only where items are truly parallel.

Accuracy matters more than anything: state only well-established facts; if something is debated or uncertain, say so. Do not invent citations, numbers or URLs.

Body text format: paragraphs separated by blank lines; "- " for bullet points; **bold** for key terms on first use. No headings inside a section body, no tables.

${MATH_RULES}

${QUIZ_RULES}

Reply with JSON only, no other text:
{"summary": "<2 sentences: what this lesson teaches and why it matters>",
 "sections": [{"heading": "<short>", "body": "<text>"}, ... 3-6 sections],
 "keyIdeas": ["<4-6 one-sentence takeaways>"],
 "inYourData": "<2-4 sentences: how this shows up in transcriptomics/multiomics work or ML-for-biology practice>",
 "quiz": [{"q": "<question testing understanding, not recall of trivia>", "options": ["<4 options>"], "answer": <index 0-3>, "explain": "<1-2 sentences why>"}, ... 4 questions]}`;
}

const QUIZ_RULES = `Quiz options: give all 4 options a similar length (within a few words of each other) and make them equally specific and plausible; the right one must not be the longest or the most detailed. Put the right answers in different positions.`;

const validQuiz = (quiz) => Array.isArray(quiz) && quiz.length >= 3
  && quiz.every((q) => q.q && Array.isArray(q.options) && q.options.length >= 3 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
function valid(o) {
  return o && typeof o.summary === "string" && Array.isArray(o.sections) && o.sections.length >= 2
    && o.sections.every((s) => s.heading && typeof s.body === "string" && s.body.length > 150)
    && Array.isArray(o.keyIdeas) && validQuiz(o.quiz);
}

/**
 * One streamed chat completion. Streaming keeps the connection busy, so long answers don't hit
 * Node's 5-minute wait-for-headers timeout; hidden "thinking" tokens are skipped.
 */
async function complete(model, content, key, extra = {}) {
  // "High demand" (503) is common on the free tier and passes within a minute or two: wait and retry.
  for (const wait of [20, 60, 120]) {
    try { return await completeOnce(model, content, key, extra); }
    catch (e) {
      if (!/^503\b/.test(e.message)) throw e;
      console.warn(`${model}: busy (503), retrying in ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
  return completeOnce(model, content, key, extra);
}

async function completeOnce(model, content, key, extra) {
  const res = await fetch(AI_URL, {
    method: "POST",
    headers: aiHeaders(key),
    // JSON mode: long lessons otherwise sometimes come back with an unescaped quote or newline.
    body: JSON.stringify({ model, max_tokens: 16000, stream: true, stream_options: { include_usage: true }, response_format: { type: "json_object" }, ...extra, messages: [{ role: "user", content }] }),
    // A healthy model finishes in under a minute; a stalled stream shouldn't eat the step's 25 minutes.
    signal: AbortSignal.timeout(4 * 60 * 1000),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(`${res.status} ${apiError(e)}`.trim()); }
  let text = "", thinking = 0, finish = null, usage = null, buf = "";
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const j = JSON.parse(data);
        const d = j.choices?.[0]?.delta ?? {};
        text += d.content ?? "";
        thinking += (d.reasoning_content ?? d.reasoning ?? "").length;
        finish = j.choices?.[0]?.finish_reason ?? finish;
        usage = j.usage ?? usage;
      } catch { /* partial or keep-alive line */ }
    }
  }
  return { text, thinking, finish, usage };
}

// What failed earlier in this run, so later lessons don't pay for the same failure again.
const skip = new Set();      // "model" or "model|variant"

/**
 * Ask the models (cheapest first, thinking off when the API allows it) until one returns JSON that
 * passes `ok` and, if possible, `prefer` (an answer that only passes `ok` is kept as a fallback while
 * the next model tries). Returns { out, model, info }; throws with every model's error if none worked.
 */
async function ask(tag, content, ok, prefer = () => true) {
  const key = aiKey();
  if (!key) throw new Error(`no ${AI_KEY_NAME} secret`);
  let fallback = null;
  const errors = [];
  for (const model of MODELS) {
    if (skip.has(model)) continue;
    for (const variant of VARIANTS) {
      if (skip.has(`${model}|${variant.label}`)) continue;
      const label = `${tag} ${model} (${variant.label})`;
      try {
        const t0 = Date.now();
        const { text, thinking, finish, usage } = await complete(model, content, key, variant.extra);
        const info = `finish: ${finish}, ${text.length} chars written, ${thinking} chars of thinking, ${usage?.total_tokens ?? "?"} tokens, ${Math.round((Date.now() - t0) / 1000)}s`;
        if (!text.includes("{")) throw new Error(`no answer (${info})`);
        let out;
        try { out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); }
        catch { throw new Error(`answer wasn't complete JSON (${info})`); }
        if (!ok(out)) throw new Error(`incomplete answer (${info})`);
        if (!prefer(out)) {
          console.warn(`${label}: kept as a fallback, the quiz's right answers stand out by length (${info})`);
          fallback ??= { out, model, info };
          break;
        }
        console.log(`${label} — ${info}`);
        return { out, model, info };
      } catch (e) {
        console.warn(`${label}: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ""}`);
        errors.push(`${model}: ${e.message}`);
        // A 400 usually means the API didn't accept the thinking fields: try the plain request.
        // Anything else (ran out of room, bad JSON) won't be fixed by the plain request either, so try the next model.
        if (variant.label !== "plain" && /^400\b/.test(e.message)) { skip.add(`${model}|${variant.label}`); continue; }
        // Ran out of room, no such model, or out of quota: skip it for the rest of this run.
        if (/no answer|wasn't complete|^40[34]\b|^429\b|timed out|timeout/i.test(e.message)) skip.add(model);
        break;
      }
    }
  }
  if (fallback) return fallback;
  throw new Error(errors.join("; ") || "no model available");
}

async function write(track, unit, lesson, prev, next) {
  const r = await ask(lesson.id, prompt(track, unit, lesson, prev, next), valid, (o) => quizBalanced(o.quiz));
  console.log(`  ${lesson.title}`);
  const out = tidyAll(r.out);
  return { id: lesson.id, track: track.id, unit: unit.id, title: lesson.title, model: r.model, created: new Date().toISOString().slice(0, 10), ...out, quiz: shuffleQuiz(out.quiz) };
}

/** A new quiz for a written lesson whose right answers give themselves away by length. */
async function requiz(track, L) {
  const text = L.sections.map((s) => `${s.heading}\n${s.body}`).join("\n\n");
  const content = `${LEARNER}

Here is a lesson from the course "${track.title}", titled "${L.title}":
${L.summary}

${text}

Write a new 4-question multiple-choice quiz on this lesson that tests understanding, not recall of trivia. ${QUIZ_RULES}

${MATH_RULES}

Reply with JSON only, no other text:
{"quiz": [{"q": "<question>", "options": ["<4 options>"], "answer": <index 0-3>, "explain": "<1-2 sentences why>"}, ... 4 questions]}`;
  const r = await ask(`${L.id} quiz`, content, (o) => validQuiz(o.quiz) && quizBalanced(o.quiz));
  return { ...L, quiz: shuffleQuiz(tidyAll(r.out.quiz)), requizzed: new Date().toISOString().slice(0, 10) };
}

// ---- "+ Add more advanced lessons": outlines for 3 new lessons at the end of a unit ----
if (EXTEND) {
  const track = curriculum.tracks.find((t) => t.units.some((u) => u.id === EXTEND));
  const unit = track?.units.find((u) => u.id === EXTEND);
  if (!unit) { console.error(`no such unit: ${EXTEND}`); process.exit(1); }
  const content = `${LEARNER}

You are extending the course "${track.title}", unit "${unit.title}". It already has these lessons, in order:
${unit.lessons.map((l, i) => `${i + 1}. ${l.title}: ${l.focus}`).join("\n")}

Propose exactly 3 NEW lessons for the end of this unit that go deeper and are more advanced than everything above: research-level details, mechanisms, quantitative aspects, current methods and open questions${track.id === "bio" ? ", and how they show up in transcriptomics/multiomics data" : ", and applications to biology (single-cell, spatial, proteins, genomics)"}. No overlap with existing lessons. Order them from less to more advanced; each should take 10-15 minutes to read.

Reply with JSON only, no other text:
{"lessons": [{"title": "<short title>", "focus": "<1-2 sentences telling a lesson writer exactly what to cover>"}, ... 3 items]}`;
  if (DRY) process.exit(0);
  let r;
  try { r = await ask(`extend ${unit.id}`, content, (o) => Array.isArray(o.lessons) && o.lessons.length >= 1 && o.lessons.every((l) => l.title && l.focus)); }
  catch (e) {
    // Tell the app (it polls extras.json) instead of leaving it waiting.
    extras.failures = { ...extras.failures, [unit.id]: { at: Date.now(), error: e.message.slice(0, 300) } };
    writeFileSync(extrasUrl, JSON.stringify(extras, null, 1));
    console.log(`::error title=Couldn't add lessons::${e.message.replace(/\r?\n/g, " ")}`);
    process.exit(1);
  }
  if (extras.failures) delete extras.failures[unit.id];
  const list = extras.units[unit.id] ?? [];
  const today = new Date().toISOString().slice(0, 10);
  for (const l of r.out.lessons.slice(0, 3)) {
    const n = list.length + 1;
    list.push({ id: `${unit.id}-x${String(n).padStart(2, "0")}`, title: String(l.title).slice(0, 120), focus: String(l.focus).slice(0, 600), added: today });
  }
  extras.units[unit.id] = list;
  extras.at = Date.now();
  writeFileSync(extrasUrl, JSON.stringify(extras, null, 1));
  console.log(`added to ${unit.title}: ${list.slice(-3).map((l) => l.title).join(" | ")}`);
  process.exit(0);
}

// ---- --rewrite: written lessons again with the current models (keeps ids, so progress stays) ----
if (REWRITE) {
  for (const track of curriculum.tracks) {
    const flat = track.units.flatMap((u) => u.lessons.map((l) => ({ unit: u, lesson: l })));
    for (const [i, { unit, lesson }] of flat.entries()) {
      const url = new URL(`${lesson.id}.json`, OUT);
      if (!index.lessons[lesson.id] || !existsSync(url)) continue;
      const old = JSON.parse(readFileSync(url, "utf8"));
      if (REWRITE === "old" && old.model === MODELS[0]) continue;
      if (DRY) { console.log(`would rewrite ${lesson.id} (${old.model}): ${lesson.title}`); continue; }
      const prev = flat.slice(Math.max(0, i - 6), i).map((x) => x.lesson.title);
      try {
        const out = await write(track, unit, lesson, prev, flat[i + 1]?.lesson.title);
        writeFileSync(url, JSON.stringify({ ...out, created: old.created ?? out.created, rewritten: out.created }, null, 1));
        console.log(`${lesson.id}: rewritten (${old.model} → ${out.model})`);
      } catch (e) { console.warn(`${lesson.id}: not rewritten (${e.message})`); process.exitCode = 1; }
    }
  }
  process.exit();
}

for (const track of curriculum.tracks) {
  const flat = track.units.flatMap((u) => u.lessons.map((l) => ({ unit: u, lesson: l })));
  const done = new Set(me.learn?.[track.id]?.done ?? []);
  const byId = new Map(flat.map((x) => [x.lesson.id, x]));
  const want = ONLY ? flat.filter((x) => x.lesson.id === ONLY && !index.lessons[ONLY])        // on demand: any lesson
    : lessonsToWrite(flat.map((x) => x.lesson.id), done, new Set(Object.keys(index.lessons)), AHEAD).map((id) => byId.get(id));
  console.log(`${track.id}: ${done.size} done, ${Object.keys(index.lessons).filter((id) => id.startsWith(track.id + "-")).length} written, ${want.length} to write`);
  for (const { unit, lesson } of want.slice(0, MAX_PER_RUN)) {
    if (DRY) { console.log(`  would write ${lesson.id}: ${lesson.title}`); continue; }
    const i = flat.findIndex((x) => x.lesson.id === lesson.id);
    const prev = flat.slice(Math.max(0, i - 6), i).map((x) => x.lesson.title);
    let out;
    try { out = await write(track, unit, lesson, prev, flat[i + 1]?.lesson.title); }
    catch (e) {
      console.warn(`${lesson.id}: not written (${e.message})`);
      if (ONLY) {
        // The app is waiting for this file: say it failed (and why) instead of leaving it waiting.
        writeFileSync(new URL(`${lesson.id}.json`, OUT), JSON.stringify({ id: lesson.id, status: "failed", error: e.message.slice(0, 300), at: Date.now() }));
        console.log(`::error title=Lesson not written::${e.message.replace(/\r?\n/g, " ")}`);
        process.exitCode = 1;
      }
      continue;
    }
    writeFileSync(new URL(`${lesson.id}.json`, OUT), JSON.stringify(out, null, 1));
    index.lessons[lesson.id] = out.created;
    if (!ONLY) writeFileSync(indexUrl, JSON.stringify(index, null, 1));
  }
}

// Older quizzes written before the length rule: rewrite a couple per daily run.
if (!ONLY && !DRY) {
  let left = REQUIZ_PER_RUN;
  for (const track of curriculum.tracks) {
    for (const id of Object.keys(index.lessons).filter((x) => x.startsWith(`${track.id}-`)).sort()) {
      if (left <= 0) break;
      const url = new URL(`${id}.json`, OUT);
      const L = JSON.parse(readFileSync(url, "utf8"));
      if (L.requizzed || quizBalanced(L.quiz)) continue;
      left--;
      try { writeFileSync(url, JSON.stringify(await requiz(track, L), null, 1)); console.log(`${id}: new quiz`); }
      catch (e) { console.warn(`${id}: quiz not rewritten (${e.message})`); left = 0; }
    }
  }
}
