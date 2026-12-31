import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { withExtras, lessonsOf, redirect, migrate, MIGRATION } from "../js/curriculum.js";
import { buildTree, buildsOn, nextLesson, writingOrder } from "../js/tree.js";
import { biologyIn } from "../scripts/lib/general.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const cur = read("learn/curriculum.json");
const extras = read("data/learn/extras.json");
const links = read("learn/links.json");
const books = read("learn/books.json");
const all = lessonsOf(withExtras(cur, extras));
const ids = new Set(all.map((l) => l.id));
// The learner's original syllabus: 110 Biology and 89 AI lessons (bio-001…bio-110, ml-001…ml-089).
const ORIGINAL = [...Array.from({ length: 110 }, (_, i) => `bio-${String(i + 1).padStart(3, "0")}`), ...Array.from({ length: 89 }, (_, i) => `ml-${String(i + 1).padStart(3, "0")}`)];

test("every lesson of the original syllabus is kept, in its original unit; Biology and applied AI with their title and focus", () => {
  const orig = read("learn/archive/manifest.json").entries.filter((e) => !e.added);
  assert.equal(orig.length, 199);
  for (const id of ORIGINAL) {
    const l = all.find((x) => x.id === id), o = orig.find((x) => x.id === id);
    assert.ok(l, `missing ${id}`);
    // General AI lessons lost their biological clauses in December 2026, at the learner's request.
    if (l.track === "bio" || l.applied) { assert.equal(l.title, o.title, id); assert.equal(l.focus, o.focus, id); }
    assert.equal(l.unit.id, o.unit, id);
    assert.ok(!l.added, `${id} is an original, not an addition`);
  }
});

test("additions are flagged and have a focus; ids are unique; both tracks keep their order of units", () => {
  const list = lessonsOf(cur);
  assert.equal(new Set(list.map((l) => l.id)).size, list.length, "unique ids");
  const added = list.filter((l) => l.added);
  assert.ok(added.filter((l) => l.track === "bio").length >= 25, "biology additions");
  assert.ok(added.filter((l) => l.track === "ml").length >= 30, "AI additions, including the theory and algebraic units");
  for (const l of added) { assert.ok(l.focus.length > 200, `${l.id} focus`); assert.match(l.id, /^(bio|ml)-\d{3}$/); assert.ok(!ORIGINAL.includes(l.id), l.id); }
  assert.deepEqual(cur.tracks.map((t) => t.id), ["bio", "ml"]);
  const bioUnits = cur.tracks[0].units.map((u) => u.id).filter((u) => !cur.tracks[0].units.find((x) => x.id === u).added);
  assert.deepEqual(bioUnits, Array.from({ length: 22 }, (_, i) => `bio-u${String(i + 1).padStart(2, "0")}`), "original units in order");
});

test("the AI track is a general book: no biology in a title or focus, except in the lessons marked applied, which come last, among the special topics", () => {
  const ai = lessonsOf(cur).filter((l) => l.track === "ml");
  assert.deepEqual(ai.filter((l) => !l.applied).flatMap((l) => biologyIn([[l.id, `${l.title}. ${l.focus}`]])), []);
  const part = (id) => read("learn/tree.json").areas.find((a) => a.lessons.some((x) => x.trim().split(" ")[0] === id)).part;
  for (const l of ai.filter((x) => x.applied)) assert.equal(part(l.id), "Special topics", l.id);
});

test("biology in a lesson is found wherever it is, and ordinary words are left alone", () => {
  assert.deepEqual(biologyIn([["hook", "Two cells come back from an RNA sequencing run."], ["quiz[0]", "A single-cell atlas"]]).map((x) => x.where), ["hook", "quiz[0]"]);
  assert.deepEqual(biologyIn([["hook", "An LSTM cell, a grid of cells, a regular expression, a genetic algorithm, a speech transcript, economics."], ["sources[0]", "A DNA paper"]]), []);
});

test("the advanced lessons the learner added stay in their unit", () => {
  for (const [unit, list] of Object.entries(extras.units)) for (const x of list) {
    const l = all.find((y) => y.id === x.id);
    assert.equal(l?.unit.id, unit);
    assert.equal(l.extra, true);
  }
});

test("the writing order: every lesson of the syllabus once, after everything it builds on, both tracks in turn", () => {
  const tree = buildTree(read("learn/tree.json"), withExtras(cur, extras));
  const order = writingOrder(tree, new Set(all.filter((l) => l.extra).map((l) => l.id)));
  assert.deepEqual([...order].sort(), lessonsOf(cur).map((l) => l.id).sort());
  for (const id of order) for (const x of buildsOn(tree, id)) assert.ok(order.indexOf(x) < order.indexOf(id), `${id} before ${x}`);
  assert.deepEqual(order.slice(0, 6).map((id) => id.slice(0, 2)), ["bi", "ml", "bi", "ml", "bi", "ml"]);
});

test("the reading list and textbook chapters point at real lessons; every original biology unit maps to a book", () => {
  for (const b of Object.values(books.tracks).flat()) { assert.ok(b.lessons.length, b.key); for (const id of b.lessons) assert.ok(ids.has(id), `${b.key}: ${id}`); }
  for (const u of cur.tracks[0].units.filter((x) => !x.added)) assert.ok(u.books?.length, `${u.id} has textbook chapters`);
  for (const r of cur.tracks[0].units.flatMap((u) => [...(u.books ?? []), ...u.lessons.flatMap((l) => l.books ?? [])])) assert.match(r, /^(MBoC7|IGA12|Weinberg3) ch\. \d+$|^(Alon2|PBoC2|Bialek)( ch\. \d+)?$/);
});

test("Methods notes exist and link to lessons of the syllabus", () => {
  assert.equal(Object.keys(links.methods).length, 24);
  for (const [u, m] of Object.entries(links.methods)) {
    assert.ok(existsSync(new URL(`../data/methods/${u}.json`, import.meta.url)), u);
    for (const id of m.lessons) assert.ok(ids.has(id), `${u} → ${id}`);
  }
});

test("the book has every lesson once, in its own track, after everything it builds on, and each part in one piece", () => {
  const file = read("learn/tree.json"), tree = buildTree(file, withExtras(cur, extras));
  const lines = file.areas.flatMap((a) => a.lessons.map((x) => x.trim().split(" ")[0]));
  assert.deepEqual([...lines].sort(), all.map((l) => l.id).sort(), "the learner's own additions are in it too");
  const parts = tree.areas.map((a) => `${a.track} ${a.part}`).filter((p, i, list) => p !== list[i - 1]);
  assert.equal(new Set(parts).size, parts.length);
  for (const a of tree.areas) a.nodes.forEach((n, i) => {
    assert.ok(n.id.startsWith(a.track), n.id);
    assert.ok(n.depth <= (a.nodes[i - 1]?.depth ?? -1) + 1 && n.depth % 1 === 0, `${n.id} is indented wrongly`);
  });
  const order = [...tree.nodes.keys()];
  for (const id of order) for (const x of buildsOn(tree, id)) assert.ok(order.indexOf(x) >= 0 && order.indexOf(x) < order.indexOf(id), `${id} builds on ${x}, which comes later`);
});

test("a lesson the learner adds follows the last lesson of its unit until it has a place", () => {
  const more = { units: { "bio-u01": [...extras.units["bio-u01"], { id: "bio-u01-x99", title: "New", focus: "f" }] } };
  const nodes = [...buildTree(read("learn/tree.json"), withExtras(cur, more)).nodes.keys()];
  assert.equal(nodes[nodes.indexOf("bio-u01-x99") - 1], "bio-006");
});

test("next lesson: the next one in reading order, then from the top; only written, unread ones", () => {
  const tree = buildTree({ areas: [{ track: "ml", lessons: ["ml-032", "  ml-033", "    ml-034", "  ml-137", "ml-134"] }] }, cur);
  const written = new Set(["ml-032", "ml-034", "ml-137", "ml-134"]);
  assert.equal(nextLesson(tree, "ml", written, new Set()), "ml-032");
  assert.equal(nextLesson(tree, "ml", written, new Set(["ml-032"]), "ml-032"), "ml-034");
  assert.equal(nextLesson(tree, "ml", written, new Set(["ml-034"]), "ml-034"), "ml-137");
  assert.equal(nextLesson(tree, "ml", written, new Set(["ml-134"]), "ml-134"), "ml-032");
  assert.equal(nextLesson(tree, "ml", written, written, "ml-032"), null);
  assert.equal(nextLesson(tree, "bio", written, new Set()), null);
});

test("old addresses redirect to where their content lives now", () => {
  const ctx = { links, known: ids, methods: new Set(["u01-01", "u11-01"]) };
  assert.equal(redirect("#/session", ctx), "#/learn");
  assert.equal(redirect("#/session/club/club-2026-12-27", ctx), "#/day/2026-12-27");
  assert.equal(redirect("#/learn/lesson/u01-01", ctx), "#/learn/methods/u01-01", "a published December lesson is a Methods note");
  assert.equal(redirect("#/learn/lesson/u04-01", ctx), "#/learn", "an unwritten December lesson goes to Learn");
  assert.equal(redirect("#/learn/lesson/u02-01", ctx), "#/learn/lesson/bio-048", "unpublished: its syllabus lesson");
  assert.equal(redirect("#/learn/lesson/ref-bio-091", ctx), "#/learn/lesson/bio-091");
  assert.equal(redirect("#/learn/ref/ref-bio-001", ctx), "#/learn/lesson/bio-001", "an unwritten reference topic: the lesson");
  assert.equal(redirect("#/learn/ref/ref-bio-040", ctx), null, "an archived reference topic stays readable");
  assert.equal(redirect("#/learn/lesson/bio-042", ctx), null, "an original id is current");
  assert.equal(redirect("#/learn/practice", ctx), "#/learn/review");
  assert.equal(redirect("#/learn/map", ctx), "#/learn");
  assert.equal(redirect("#/watching", ctx), "#/library/watching");
  assert.equal(redirect("#/watching/paper/10.1101%2Fx", ctx), null, "a Watching paper keeps its page");
  assert.equal(redirect("#/library/notebook", ctx), "#/notebook");
  assert.equal(redirect("#/library/week", ctx), "#/notebook");
  assert.equal(redirect("#/day/2026-12-01", ctx), null);
});

const memory = (init = {}) => { const m = structuredClone(init); return { get: (k, d) => (k in m ? structuredClone(m[k]) : d), set: (k, v) => { m[k] = structuredClone(v); }, m }; };

test("migration from the December 2026 course: notes and history move to Methods notes, first-syllabus progress maps to the original ids", () => {
  const s = memory({
    migrated: 2,
    legacy: { done: ["bio-001", "ml-002"], finishedOn: { "bio-001": "2026-10-18" }, migrated: "2026-12-20" },
    notes: { "#/learn/lesson/u01-04": { title: "Zeros", takeaway: "sampling", highlights: [{ text: "a" }] }, "#/day/2026-12-01": { takeaway: "x", highlights: [] }, "#/learn/archive/bio-001": { takeaway: "old", highlights: [] } },
    reading: { "#/learn/lesson/u01-04": { state: "read" }, "#/day/2026-12-01": { state: "opened" } },
    saved: [{ url: "u", title: "t" }], retrieval: { "sampling-zeros": { box: 2, due: "2026-12-30" } }, finished: { "u01-04": "2026-12-21" },
  });
  assert.equal(migrate(s, null, ids, "2026-12-28"), true);
  assert.deepEqual(Object.keys(s.m.notes).sort(), ["#/day/2026-12-01", "#/learn/archive/bio-001", "#/learn/methods/u01-04"]);
  assert.equal(s.m.notes["#/learn/methods/u01-04"].takeaway, "sampling");
  assert.equal(s.m.reading["#/learn/methods/u01-04"].state, "read");
  assert.deepEqual(s.m.chapters, { "bio-001": { read: "2026-10-18", from: "v1" }, "ml-002": { read: "2026-12-20", from: "v1" } });
  assert.deepEqual(s.m.saved, [{ url: "u", title: "t" }], "saved papers kept");
  assert.equal(s.m.retrieval["sampling-zeros"].box, 2, "review history kept");
  assert.equal(s.m.finished["u01-04"], "2026-12-21");
  assert.equal(s.m.migrated, MIGRATION);
  const before = JSON.stringify(s.m);
  assert.equal(migrate(s, null, ids, "2026-12-29"), false, "runs once");
  assert.equal(JSON.stringify(s.m), before);
});

test("migration from the first syllabus straight to this version (a device that skipped December)", () => {
  const s = memory({ notes: { "#/learn/lesson/bio-003": { takeaway: "lipids", highlights: [] } }, reading: {} });
  migrate(s, { learn: { bio: { done: ["bio-003", "nope-001"] } } }, ids, "2026-12-28");
  assert.ok(s.m.notes["#/learn/archive/bio-003"], "notes on the first edition stay with the first edition");
  assert.equal(s.m.chapters["bio-003"].from, "v1");
  assert.ok(!s.m.chapters["nope-001"]);
});
