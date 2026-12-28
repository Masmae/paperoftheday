import { test } from "node:test";
import assert from "node:assert/strict";
import { planSession, planClub, currentSession, advance, nextLesson, offerClub, paperFor, paperMatches } from "../js/plan.js";
import { lesson, course } from "./fixtures/lesson.mjs";

const item = (id, kind = "recall") => ({ id, kind, skill: "umi-count" });
const recall = [{ skill: "umi-count", item: item("u01-01:r1") }, { skill: "pseudoreplication", item: item("u05-01:r2") }, { skill: "normalization", item: item("u04-04:r3") }];
const paper = { href: "#/day/2026-12-27", title: "Virtual ST", question: "What does the model predict?" };
const kinds = (p) => p.steps.map((s) => s.kind);

test("12 minutes: recall, predict, mechanism, worked, checks, faded, evidence, explain-back, in that order", () => {
  const p = planSession({ mode: 12, lesson: lesson(), recall, paper });
  assert.equal(p.kind, "lesson");
  assert.deepEqual(kinds(p), ["recall", "recall", "predict", "learn", "check", "worked", "learn", "faded", "evidence", "teachBack", "finish"]);
  assert.deepEqual(p.steps[3].blocks, [0, 1, 2], "consecutive explanations and a diagram form one step");
  assert.ok(!p.steps.some((s) => s.kind === "deep"), "deeper material only in 20 minutes");
  assert.equal(new Set(p.steps.map((s) => s.key)).size, p.steps.length, "keys are unique");
});

test("12 minutes without a paper that fits: a transfer case takes the evidence step's place", () => {
  const k = kinds(planSession({ mode: 12, lesson: lesson(), recall }));
  assert.ok(!k.includes("evidence"));
  assert.equal(k[k.indexOf("teachBack") - 1], "transfer");
});

test("20 minutes adds the deeper material (code), a transfer case and applying it to your work", () => {
  const p = planSession({ mode: 20, lesson: lesson(), recall, paper });
  const k = kinds(p);
  assert.ok(k.includes("deep"));
  assert.ok(k.indexOf("transfer") > k.indexOf("evidence") && k.indexOf("apply") > k.indexOf("transfer") && k.indexOf("teachBack") > k.indexOf("apply"));
  assert.equal(k.at(-1), "finish");
});

test("5 minutes: two recalls and one fresh application; a taste of the lesson before anything is learned", () => {
  const p = planSession({ mode: 5, lesson: lesson(), recall, application: { skill: "normalization", item: item("u04-04:r5", "apply") } });
  assert.deepEqual(kinds(p), ["recall", "recall", "recall", "finish"]);
  assert.equal(p.steps[2].application, true);
  const t = planSession({ mode: 5, lesson: lesson(), recall: [] });
  assert.equal(t.kind, "taste");
  assert.deepEqual(kinds(t), ["predict", "learn", "check", "finish"]);
});

test("a large backlog turns the morning into a review instead of a new lesson", () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ skill: `s${i}`, item: item(`x:r${i}`) }));
  const p = planSession({ mode: 12, lesson: lesson(), recall: many, backlog: 20 });
  assert.equal(p.kind, "review");
  assert.equal(p.lessonId, null);
  assert.equal(p.steps.filter((s) => s.kind === "recall").length, 5);
});

test("resume: the same day's unfinished session comes back at the same step with its answers", () => {
  const build = () => planSession({ mode: 12, lesson: lesson(), recall, paper });
  let s = currentSession(null, "2026-12-28", build);
  assert.equal(s.at, 0);
  s = advance(s, { choice: 1, ok: true });
  s = advance(s, { choice: 0, ok: false });
  s = advance(s, { choice: 1 });
  const saved = JSON.parse(JSON.stringify(s));               // as stored in localStorage, then a reload
  let rebuilt = 0;
  const again = currentSession(saved, "2026-12-28", () => { rebuilt++; return build(); }, { "u04-04": 1 });
  assert.equal(rebuilt, 0, "a resumed session is not re-planned (its recall items stay the same)");
  assert.equal(again.at, 3);
  assert.equal(again.plan.steps[again.at].kind, "learn");
  assert.deepEqual(again.answers["recall:1"], { choice: 0, ok: false });
});

test("resume: a new day, a finished session, or a rewritten lesson starts fresh", () => {
  const build = () => planSession({ mode: 12, lesson: lesson(), recall });
  const s = advance(currentSession(null, "2026-12-28", build), { ok: true });
  assert.equal(currentSession(s, "2026-12-29", build).at, 0);
  assert.equal(currentSession({ ...s, done: true }, "2026-12-28", build).at, 0);
  assert.equal(currentSession(s, "2026-12-28", build, { "u04-04": 2 }).at, 0);
});

test("advancing to the finish step marks the session done; going back keeps answers", () => {
  let s = currentSession(null, "2026-12-28", () => planSession({ mode: 5, lesson: lesson(), recall: recall.slice(0, 1), application: { skill: "normalization", item: item("u04-04:r5", "apply") } }));
  s = advance(s, { ok: true });
  s = advance(s, { ok: true });
  assert.equal(s.plan.steps[s.at].kind, "finish");
  assert.equal(s.done, true);
  const back = advance(s, undefined, 0);
  assert.equal(back.at, 0);
  assert.ok(back.answers["recall:0"]);
});

test("the next lesson follows the pilot order, then the curriculum, skipping unpublished and finished", () => {
  const pub = new Set(["u01-01", "u04-04", "u05-01"]);
  assert.equal(nextLesson(course, pub, new Set()), "u01-01");
  assert.equal(nextLesson(course, pub, new Set(["u01-01"])), "u04-04");
  assert.equal(nextLesson(course, new Set(["u05-01"]), new Set()), "u05-01");
  assert.equal(nextLesson(course, pub, pub), null);
});

test("journal club: offered for a strong case today, else at least weekly from the last two weeks", () => {
  const clubs = { "club-2026-12-27": { date: "2026-12-27", teachingValue: 4 }, "club-2026-12-20": { date: "2026-12-20", teachingValue: 3 } };
  assert.equal(offerClub(clubs, "2026-12-27"), "club-2026-12-27");
  assert.equal(offerClub(clubs, "2026-12-28"), "club-2026-12-27", "recent, and none done this week");
  assert.equal(offerClub(clubs, "2026-12-28", { "club-2026-12-27": "2026-12-27" }), null, "one was done in the last 6 days");
  assert.equal(offerClub(clubs, "2027-01-05", { "club-2026-12-27": "2026-12-27" }), null, "nothing recent left");
  assert.equal(offerClub({ "club-2026-12-28": { date: "2026-12-28", teachingValue: 2 } }, "2026-12-28", { x: "2026-12-26" }), null, "weak case, club done recently");
  assert.deepEqual(kinds(planClub({ id: "club-2026-12-27" })), ["club-predict", "club-evidence", "club-primer", "club-critique", "club-verdict", "club-finish"]);
});

test("evidence paper: only one that names the lesson's concept and shares its topic; today's pick first", () => {
  const spec = { concepts: ["scrna"], paperMatch: ["\\bUMIs?\\b", "unique molecular identifier"] };
  const summary = { tldr: "A model of counts.", findings: [] };
  const umi = { title: "Correcting UMI collisions in droplet data", tags: ["scrna"], summary };
  assert.ok(paperMatches(spec, umi));
  assert.ok(!paperMatches(spec, { ...umi, summary: null }), "no summary, nothing to read the evidence from");
  assert.ok(!paperMatches(spec, { title: "An atlas of human lung cells", tags: ["scrna", "cellatlas"], summary }), "a shared topic tag alone isn't enough");
  assert.ok(!paperMatches(spec, { title: "UMI-free spatial imaging", tags: ["spatial"], summary }), "the concept term without the topic isn't enough");
  const rows = [{ date: "2026-12-27", also: 1, title: "b" }, { date: "2026-12-27", also: null, title: "pick" }, { date: "2026-12-20", also: null, title: "old" }];
  assert.equal(paperFor(rows, "2026-12-27").title, "pick");
  assert.equal(paperFor(rows, "2026-12-30").title, "b", "else the newest match");
  assert.equal(paperFor([], "2026-12-27"), null);
});
