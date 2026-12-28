import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBackup, mergeKey, readBackup, KEYS } from "../js/backup.js";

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
  const me = mergeKey("me", { watch: { authors: ["A"] } }, { watch: null });
  assert.deepEqual(me.watch, { authors: ["A"] });
});

test("restoring learning: the further skill state wins, the latest review wins, notebooks are united", () => {
  const sk = mergeKey("skills", { a: { state: "practicing", log: [] }, b: { state: "retained" } }, { a: { state: "understood", log: [1] }, b: { state: "introduced" }, c: { state: "introduced" } });
  assert.deepEqual([sk.a.state, sk.b.state, sk.c.state], ["understood", "retained", "introduced"]);
  const r = mergeKey("retrieval", { a: { box: 1, last: "2026-12-20" } }, { a: { box: 3, last: "2026-12-25" }, b: { box: 0 } });
  assert.deepEqual([r.a.box, !!r.b], [3, true]);
  const nb = mergeKey("notebook", { checks: [{ id: "x" }], entries: [] }, { checks: [{ id: "x" }, { id: "y" }], entries: [{ id: "teachBack:u04-04" }] });
  assert.deepEqual(nb.checks.map((c) => c.id), ["x", "y"]);
  assert.equal(nb.entries.length, 1);
  assert.deepEqual(mergeKey("session", { day: "b" }, { day: "a" }), { day: "b" }, "this device's session in progress is kept");
});

test("restoring merges notebook ideas (newer edit wins) and read lessons, and keeps old backups' keys", () => {
  const cur = [{ id: "a", text: "mine", at: "2026-12-20", updated: "2026-12-21T00:00:00Z" }];
  const inc = [{ id: "a", text: "older", at: "2026-12-20", updated: "2026-12-20T00:00:00Z" }, { id: "b", text: "other device", at: "2026-12-22", updated: "2026-12-22T00:00:00Z" }];
  const ideas = mergeKey("ideas", cur, inc);
  assert.deepEqual(ideas.map((x) => [x.id, x.text]), [["b", "other device"], ["a", "mine"]]);
  const ch = mergeKey("chapters", { "bio-001": { opened: "2026-12-25" } }, { "bio-001": { read: "2026-12-24", opened: "2026-12-24" }, "ml-001": { read: "2026-12-23" } });
  assert.deepEqual(ch["bio-001"], { read: "2026-12-24", opened: "2026-12-24" });
  assert.equal(ch["ml-001"].read, "2026-12-23");
  for (const k of ["skills", "sessionLog", "notebook", "legacy", "ideas", "chapters"]) assert.ok(KEYS.includes(k), k);
});
