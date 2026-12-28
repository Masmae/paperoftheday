import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { redirectOld, migrate, MIGRATION, oldEntriesFor } from "../js/course.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const manifest = read("learn/manifest.json");
const course = read("learn/course.json");
const extras = read("data/learn/extras.json");
const coreIds = new Set(course.units.flatMap((u) => u.lessons.map((l) => l.id)));

// The 199 lessons of the old two-track syllabus, by their ids (bio-001…bio-110, ml-001…ml-089).
const OLD = [...Array.from({ length: 110 }, (_, i) => `bio-${String(i + 1).padStart(3, "0")}`), ...Array.from({ length: 89 }, (_, i) => `ml-${String(i + 1).padStart(3, "0")}`)];

test("the manifest covers all 199 old syllabus lessons and every added extra, once each", () => {
  const ids = manifest.entries.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, "no duplicates");
  for (const id of OLD) assert.ok(ids.includes(id), `missing ${id}`);
  for (const l of Object.values(extras.units).flat()) assert.ok(ids.includes(l.id), `missing extra ${l.id}`);
  assert.equal(ids.length, 199 + Object.values(extras.units).flat().length);
  assert.equal(manifest.counts.total, ids.length);
});

test("every entry has a disposition with a real destination; nothing is retired", () => {
  for (const e of manifest.entries) {
    assert.ok(["rewritten", "merged", "reference"].includes(e.disposition), `${e.id}: ${e.disposition}`);
    if (e.disposition !== "reference") assert.ok(coreIds.has(e.target), `${e.id} → ${e.target}`);
    else assert.match(e.reference, /^ref-/, e.id);
    if (e.related) assert.ok(coreIds.has(e.related), `${e.id} related ${e.related}`);
    assert.ok(e.title && e.focus, e.id);
  }
});

test("every old lesson that was written is marked so (its archived text stays readable)", () => {
  const files = readdirSync(new URL("../data/learn/", import.meta.url)).filter((f) => /^(bio|ml)-.+\.json$/.test(f)).map((f) => f.replace(".json", ""));
  for (const id of files) assert.equal(manifest.entries.find((e) => e.id === id)?.written, true, id);
});

test("old links redirect: to the core lesson, or to the reference topic when only it is written", () => {
  const none = { lessons: new Set(), references: new Set() };
  assert.equal(redirectOld("bio-101", manifest, none).href, "#/learn/lesson/u04-04", "rewritten");
  assert.equal(redirectOld("bio-091", manifest, none).href, "#/learn/lesson/u01-05", "merged, nothing written: the core lesson's page");
  assert.equal(redirectOld("bio-091", manifest, { lessons: new Set(), references: new Set(["ref-bio-091"]) }).href, "#/learn/ref/ref-bio-091", "merged, only the reference written");
  assert.equal(redirectOld("bio-091", manifest, { lessons: new Set(["u01-05"]), references: new Set(["ref-bio-091"]) }).href, "#/learn/lesson/u01-05");
  assert.equal(redirectOld("bio-001", manifest, none).href, "#/learn/ref/ref-bio-001", "reference");
  assert.equal(redirectOld("bio-u01-x01", manifest, none).href, "#/learn/ref/ref-bio-u01-x01", "an added extra");
  assert.equal(redirectOld("nope-001", manifest, none), null);
  for (const id of OLD) assert.ok(redirectOld(id, manifest, none)?.href.startsWith("#/learn/"), id);
});

test("a core lesson knows which old topics it absorbed", () => {
  const from = oldEntriesFor(manifest, "u04-04").map((e) => e.id);
  assert.ok(from.includes("bio-101") && from.includes("bio-094"));
});

const memStore = (init = {}) => {
  const m = structuredClone(init);
  return { get: (k, d) => (k in m ? structuredClone(m[k]) : d), set: (k, v) => { m[k] = structuredClone(v); }, data: m };
};

test("migration keeps old progress as history, moves notes to the archived lessons, awards no mastery, runs once", () => {
  const s = memStore({
    notes: { "#/learn/lesson/bio-002": { takeaway: "ΔG", highlights: [] }, "#/day/2026-12-27": { takeaway: "VST", highlights: [] } },
    reading: { "#/learn/lesson/bio-002": { state: "read" } },
    lessonLog: { "bio-002": "2026-11-02" },
    srs: { "bio-002#0": { box: 2 } },
  });
  assert.equal(migrate(s, { learn: { bio: { done: ["bio-002", "bio-999"] } } }, manifest, "2026-12-28"), true);
  assert.deepEqual(s.data.legacy.done, ["bio-002"], "unknown ids dropped");
  assert.deepEqual(s.data.legacy.finishedOn, { "bio-002": "2026-11-02" });
  assert.equal(s.data.legacy.cards, 1);
  assert.ok(s.data.notes["#/learn/archive/bio-002"]);
  assert.ok(!s.data.notes["#/learn/lesson/bio-002"]);
  assert.ok(s.data.notes["#/day/2026-12-27"], "paper notes untouched");
  assert.ok(s.data.reading["#/learn/archive/bio-002"]);
  assert.equal(s.data.skills, undefined, "no skill states awarded");
  assert.equal(s.data.migrated, MIGRATION);
  assert.equal(migrate(s, { learn: { bio: { done: ["bio-003"] } } }, manifest, "2026-12-29"), false);
  assert.deepEqual(s.data.legacy.done, ["bio-002"]);
});
