import { test } from "node:test";
import assert from "node:assert/strict";
import { redact } from "../scripts/lib/papers.mjs";

// Fake ids and keys are built at runtime, so no key-shaped literal sits in the repo (secret scanning).
const FAKE_WORKSPACE = "wrk" + "_" + "T".repeat(26);
const FAKE_GEMINI_KEY = "AIza" + "Sy" + "X".repeat(33);

test("provider errors lose links, account ids and keys, and keep the message", () => {
  const msg = `Insufficient balance. Manage your subscription at https://opencode.ai/console/${FAKE_WORKSPACE}/go to continue.`;
  const out = redact(msg);
  assert.ok(!out.includes("opencode.ai") && !out.includes("wrk_"), out);
  assert.match(out, /^Insufficient balance\. Manage your subscription at \[link removed\] to continue\.$/);
  const gemini = redact(`API key not valid: ${FAKE_GEMINI_KEY}. Please pass a valid API key.`);
  assert.ok(!gemini.includes("AIza"), gemini);
  assert.match(gemini, /^API key not valid: \[id removed\]\. Please pass a valid API key\.$/);
  assert.equal(redact("token ghp_abcdefghijklmnop1234 and github_pat_11ABCDEFG_xyz123 and sk-proj-abcdefgh123"), "token [id removed] and [id removed] and [id removed]");
  assert.equal(redact("429 daily quota used up for gemini-3.6-flash"), "429 daily quota used up for gemini-3.6-flash", "ordinary text unchanged");
  assert.equal(redact(null), null);
});
