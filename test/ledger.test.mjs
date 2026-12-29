import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { openLedger, budgetUSD, spentIn, costOf, worstCase, Budget } from "../scripts/lib/ledger.mjs";
import { chat, goUsage, Refused } from "../scripts/lib/papers.mjs";

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** A ledger directory with earlier runs' files: [[fileName, { task, usd }], …]. */
function ledgerDir(files = []) {
  const d = mkdtempSync(join(tmpdir(), "ledger-"));
  dirs.push(d);
  for (const [name, r] of files) writeFileSync(join(d, name), JSON.stringify({ calls: 1, ...r }));
  return pathToFileURL(d + "/");
}
const DEC = new Date("2026-12-28T12:00:00Z");

test("cost: input and output (thinking included) at the model's prices; an unknown model costs as Carbon", () => {
  // 1M prompt tokens, 2M beyond the prompt (answer and thinking) though completion_tokens reports only the answer.
  const usage = { prompt_tokens: 1e6, completion_tokens: 5e5, total_tokens: 3e6 };
  assert.equal(costOf("gemini-3.5-flash-lite", usage), 0.3 + 2 * 2.5);
  assert.equal(costOf("gemini-4-carbon", usage), 4 + 2 * 20);
  assert.equal(costOf("gemini-9-mystery", usage), costOf("gemini-4-carbon", usage));
  assert.equal(worstCase("gemini-9-mystery", 3e6, 1e6), worstCase("gemini-4-carbon", 3e6, 1e6));
  assert.equal(worstCase("gemini-helium", 3e6, 1e6), 1.5 + 7.5);
});

test("cap: a paid call whose worst case could take the month over the budget is refused", () => {
  const dir = ledgerDir([["2026-12-03-daily-1-1.json", { task: "daily", usd: 7.9 }]]);
  const l = openLedger("daily", { dir, now: DEC, budget: 8, reserve: 3 });
  assert.doesNotThrow(() => l.guard("gemini-3.5-flash-lite", 0.09));
  assert.throws(() => l.guard("gemini-3.5-flash-lite", 0.11), Budget);
  l.record("gemini-3.5-flash-lite", 0.08);
  assert.throws(() => l.guard("gemini-3.5-flash-lite", 0.03), Budget, "this run's own spend counts too");
  assert.equal(Math.round(spentIn("2026-12", dir).usd * 100) / 100, 7.98);
});

test("reservation: lessons stop at budget minus the paper's $3; the paper may use the rest of the budget", () => {
  const dir = ledgerDir([["2026-12-10-lessons-2-1.json", { task: "lessons", usd: 4.9 }], ["2026-12-11-daily-3-1.json", { task: "daily", usd: 0.5 }]]);
  const lessons = openLedger("lessons", { dir, now: DEC, budget: 8, reserve: 3 });
  assert.throws(() => lessons.guard("gemini-4-carbon", 0.2), Budget);
  assert.doesNotThrow(() => lessons.guard("gemini-4-carbon", 0.09));
  const paper = openLedger("daily", { dir, now: DEC, budget: 8, reserve: 3 });
  assert.doesNotThrow(() => paper.guard("gemini-3.6-flash", 2.5));
  // The paper's spending counts against the whole budget for lessons too.
  const busy = ledgerDir([["2026-12-10-daily-4-1.json", { task: "daily", usd: 7.5 }]]);
  assert.throws(() => openLedger("briefs", { dir: busy, now: DEC, budget: 8, reserve: 3 }).guard("gemini-3.5-flash-lite", 0.6), Budget);
  assert.throws(() => openLedger("outline", { dir: busy, now: DEC, budget: 8, reserve: 3 }).guard("gemini-3.5-flash-lite", 0.6), Budget);
});

test("month reset: on the 1st (UTC) last month's spend no longer counts, and older files are pruned", () => {
  const dir = ledgerDir([["2026-11-30-lessons-5-1.json", { task: "lessons", usd: 4.99 }], ["2026-10-02-daily-6-1.json", { task: "daily", usd: 1 }]]);
  const l = openLedger("lessons", { dir, now: new Date("2026-12-01T00:30:00Z"), budget: 8, reserve: 3 });
  assert.doesNotThrow(() => l.guard("gemini-4-carbon", 4.9));
  assert.equal(l.spent().usd, 0);
  assert.equal(spentIn("2026-11", dir).usd, 4.99);
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith("2026-10")), []);
});

test("free-key routing: Flash/Flash-Lite/Helium/Hydrogen go to the free key at no cost; Carbon and fallbacks use the paid key under the guard", async (t) => {
  const env = { ...process.env };
  const realFetch = globalThis.fetch;
  t.after(() => { process.env = env; globalThis.fetch = realFetch; });
  process.env.GEMINI_API_KEY = "paid-test"; process.env.GEMINI_FREE_KEY = "free-test";
  const calls = [];
  let freeFails = false;
  globalThis.fetch = async (url, init) => {
    const key = init.headers.Authorization.slice(7), model = JSON.parse(init.body).model;
    calls.push(`${key}:${model}`);
    if (key === "free-test" && freeFails) return new Response(JSON.stringify({ error: { message: "GenerateRequestsPerDayPerProjectPerModel" } }), { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1000, completion_tokens: 500, total_tokens: 2000 } }), { status: 200 });
  };
  const ledger = openLedger("lessons", { dir: ledgerDir(), now: DEC, budget: 8, reserve: 3 });
  const msg = [{ role: "user", content: "x" }];

  for (const m of ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-helium", "gemini-4-hydrogen"]) assert.equal((await chat(m, msg)).usd, 0);
  assert.deepEqual(calls.splice(0), ["free-test:gemini-3.5-flash-lite", "free-test:gemini-3.6-flash", "free-test:gemini-helium", "free-test:gemini-4-hydrogen"]);
  assert.equal(ledger.mine().usd, 0);

  assert.equal((await chat("gemini-4-carbon", msg)).usd, (1000 * 4 + 1000 * 20) / 1e6);
  assert.deepEqual(calls.splice(0), ["paid-test:gemini-4-carbon"]);

  freeFails = true;
  const r = await chat("gemini-3.8-flash", msg);
  assert.deepEqual(calls.splice(0), ["free-test:gemini-3.8-flash", "paid-test:gemini-3.8-flash"]);
  assert.equal(r.usd, (1000 * 0.75 + 1000 * 3.75) / 1e6);

  // "free:" never falls back to the paid key.
  await assert.rejects(chat("free:gemini-4-hydrogen", msg), /free key/);
  assert.deepEqual(calls.splice(0), ["free-test:gemini-4-hydrogen"]);

  // Over budget: the paid fallback is refused before any request is sent.
  const spent = 8 - ledger.mine().usd - 0.001;
  ledger.record("gemini-4-neon", spent);
  await assert.rejects(chat("gemini-4-neon", msg), Budget);
  assert.deepEqual(calls, []);
});

test("OpenCode Go: $0 and unguarded even with the budget used, a session header per lesson, and a 429 drops it for the run", async (t) => {
  const env = { ...process.env };
  const realFetch = globalThis.fetch;
  t.after(() => { process.env = env; globalThis.fetch = realFetch; });
  process.env.OPENCODE_API_KEY = "go-test";
  const seen = [];
  let used = false, finish = "stop", month = 40, refuse = false;
  globalThis.fetch = async (url, init) => {
    if (/\/usage$/.test(url)) return new Response(JSON.stringify({ usage: Object.fromEntries(["rolling", "weekly", "monthly"].map((k) => [k, { status: "ok", percent: k === "monthly" ? month : 5, resetsAt: "2027-01-01T00:00:00Z" }])) }), { status: 200 });
    seen.push({ url, session: init.headers["x-opencode-session"], model: JSON.parse(init.body).model });
    if (refuse) return new Response(JSON.stringify({ error: { message: "not allowed" } }), { status: 403 });
    if (used) return new Response(JSON.stringify({ error: { message: "allowance" } }), { status: 429 });
    const events = [{ choices: [{ delta: { content: "{\"a\": \"é" } }] }, { choices: [{ delta: { content: "\"}" }, finish_reason: finish }] }, { choices: [], usage: { prompt_tokens: 1e6, total_tokens: 2e6 } }];
    const bytes = new TextEncoder().encode(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n");
    // One byte at a time: events and characters split across chunks must still be read whole.
    return new Response(new ReadableStream({ start(c) { for (const b of bytes) c.enqueue(new Uint8Array([b])); c.close(); } }), { status: 200 });
  };
  const ledger = openLedger("lessons", { dir: ledgerDir([["2026-12-01-lessons-7-1.json", { task: "lessons", usd: 8 }]]), now: DEC, budget: 8, reserve: 3 });
  const msg = [{ role: "user", content: "x" }];
  const answer = await chat("opencode/glm-5.3", msg, { session: "paperoftheday-lesson-ml-042" });
  assert.deepEqual([answer.usd, answer.text], [0, '{"a": "é"}']);
  assert.equal(seen[0].session, "paperoftheday-lesson-ml-042");
  assert.equal(seen[0].model, "glm-5.3");
  assert.match(seen[0].url, /^https:\/\/opencode\.ai\/inference\/go\/openai\/v1\/chat\/completions$/);
  assert.deepEqual([ledger.mine().usd, ledger.mine().go], [0, 1]);
  // Close to the plan's limit (a spare tenth is kept), nothing is sent.
  month = 90; await goUsage({ fresh: true });
  await assert.rejects(chat("opencode/glm-5.3", msg), Budget);
  assert.equal(seen.length, 1);
  month = 40; await goUsage({ fresh: true });
  // A refusal is its own kind of stop.
  refuse = true;
  await assert.rejects(chat("opencode/glm-5.3", msg), Refused);
  refuse = false; seen.pop();
  finish = "length";
  await assert.rejects(chat("opencode/glm-5.3", msg), /cut off/);
  seen.pop();
  used = true;
  await assert.rejects(chat("opencode/glm-5.3", msg), /429/);
  await assert.rejects(chat("opencode/kimi-k3.1-pro", msg), /used up earlier/);
  assert.equal(seen.length, 2, "no request after the 429");
});

test("a malformed budget is an error, never an unlimited budget", (t) => {
  const was = process.env.AI_MONTHLY_BUDGET_USD;
  t.after(() => { if (was === undefined) delete process.env.AI_MONTHLY_BUDGET_USD; else process.env.AI_MONTHLY_BUDGET_USD = was; });
  process.env.AI_MONTHLY_BUDGET_USD = "$8";
  assert.throws(() => budgetUSD(), /plain number/);
  process.env.AI_MONTHLY_BUDGET_USD = "";
  assert.equal(budgetUSD(), 8);
});
