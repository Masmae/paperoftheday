import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBackup, mergeKey, readBackup } from "../js/backup.js";

test("a backup holds your data but never the GitHub token", () => {
  const store = { saved: [{ url: "a" }], ghToken: "secret", notes: {} };
  const b = makeBackup((k) => store[k], "2026-12-27T00:00:00Z");
  assert.deepEqual(Object.keys(b.data).sort(), ["notes", "saved"]);
  assert.deepEqual(readBackup(JSON.parse(JSON.stringify(b))), b.data);
  assert.throws(() => readBackup({ hello: 1 }), /isn't a Paper of the Day backup/);
});

test("restoring merges: nothing here is lost, newer notes and further reading win", () => {
  assert.deepEqual(mergeKey("saved", [{ url: "a" }], [{ url: "a" }, { url: "b" }]).map((s) => s.url), ["a", "b"]);
  const r = mergeKey("reading", { "#/day/x": { state: "opened", seen: "2026-12-01" } }, { "#/day/x": { state: "read", readAt: "2026-12-02", seen: "2026-12-02" }, "#/day/y": { state: "opened" } });
  assert.equal(r["#/day/x"].state, "read");
  assert.ok(r["#/day/y"]);
  const n = mergeKey("notes", { h: { takeaway: "old", highlights: [{ text: "one" }], updated: "1" } }, { h: { takeaway: "new", highlights: [{ text: "one" }, { text: "two" }], updated: "2" } });
  assert.equal(n.h.takeaway, "new");
  assert.deepEqual(n.h.highlights.map((x) => x.text), ["one", "two"]);
  const me = mergeKey("me", { learn: { bio: { done: ["bio-001"] } }, watch: { authors: ["A"] } }, { learn: { bio: { done: ["bio-002"] } }, watch: null });
  assert.deepEqual(me.learn.bio.done, ["bio-001", "bio-002"]);
  assert.deepEqual(me.watch, { authors: ["A"] });
});
