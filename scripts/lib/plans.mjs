// Models on the owner's own plans (GPT on ChatGPT, Claude on Claude), through the omp command line
// signed in on this computer. Only for runs the owner starts here (LESSON_PROVIDER=gpt); nothing on
// GitHub can use it. A plan has a five-hour and a weekly limit and no price per call: a run stops at
// CODEX_STOP or CLAUDE_STOP percent of either (default 80), so the rest stays free for the owner's own use.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Budget } from "./ledger.mjs";

const PLANS = {
  codex: { name: "ChatGPT", provider: "openai-codex", stop: Number(process.env.CODEX_STOP || 80) },
  claude: { name: "Claude", provider: "anthropic", stop: Number(process.env.CLAUDE_STOP || 80) },
};
/** Whether a model is named for a plan: "codex/gpt-6.2-sol", "claude/claude-opus-5-6". */
export const isOnPlan = (model) => Object.hasOwn(PLANS, model.split("/")[0]);
const SYSTEM = "You write, correct and review lessons. Follow the user's instructions exactly and answer with the JSON they ask for, nothing else.";

function omp(args, { cwd, timeout }) {
  return new Promise((resolve, reject) => {
    const p = spawn("omp", args, { cwd, stdio: ["ignore", "pipe", "pipe"], timeout });
    const out = [], err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", reject);
    p.on("close", (code, signal) => (code === 0 ? resolve(Buffer.concat(out).toString("utf8")) : reject(new Error(`omp ended with ${signal ?? code}: ${Buffer.concat(err).toString("utf8").trim().slice(-300)}`))));
  });
}

const read = new Map();     // plan → { at, meters }
/** A plan's limits: [{ name, used (percent), resetsAt }], read at most every two minutes. */
async function usageOf(plan) {
  const last = read.get(plan);
  if (last && Date.now() - last.at < 120_000) return last.meters;
  const r = JSON.parse(await omp(["usage", "--json", "--redact", "-p", plan.provider], { cwd: tmpdir(), timeout: 60_000 }));
  const limits = r.reports?.[0]?.limits ?? [];
  if (!limits.length) throw new Error(`the ${plan.name} plan's usage is unknown`);
  const meters = limits.map((l) => ({ name: l.label, used: l.amount.used, resetsAt: new Date(l.window.resetsAt).toISOString() }));
  read.set(plan, { at: Date.now(), meters });
  return meters;
}

/** The last answer in omp's JSON lines: { text, usage, list (what it would cost by the token) }. Throws unless the provider's `model` itself answered. */
export function readAnswer(lines, provider, model) {
  const m = lines.split("\n").filter((l) => l.startsWith('{"type":"turn_end"')).map((l) => JSON.parse(l).message).at(-1);
  if (!m) throw new Error("no answer");
  if (m.stopReason !== "stop") throw new Error(`stopped: ${m.stopReason}${m.errorMessage ? ` (${m.errorMessage})` : ""}`);
  if (m.provider !== provider || m.model !== model) throw new Error(`${m.provider}/${m.model} answered instead of ${provider}/${model}`);
  const u = m.usage;
  return { text: m.content.filter((c) => c.type === "text").map((c) => c.text).join(""), list: u.cost.total,
    usage: { prompt_tokens: u.input + u.cacheRead + u.cacheWrite, completion_tokens: u.output, total_tokens: u.totalTokens } };
}

/** One answer from a model on a plan. Throws Budget at the plan's stopping point. */
export async function askPlan(spec, prompt, { effort = "low", timeout = 15 * 60 * 1000 } = {}) {
  const [kind, model] = spec.split("/"), plan = PLANS[kind];
  const now = await usageOf(plan);
  if (now.some((m) => m.used >= plan.stop)) throw new Budget(`the ${plan.name} plan's stopping point is reached: ${now.map((m) => `${m.name} ${m.used}%`).join(", ")}`);
  const dir = mkdtempSync(join(tmpdir(), "potd-plan-"));
  try {
    writeFileSync(join(dir, "prompt.txt"), prompt);
    const args = ["-p", "--mode", "json", "--model", `${plan.provider}/${model}`, "--thinking", effort, "--no-tools", "--no-session", "--no-lsp", "--system-prompt", SYSTEM, "@prompt.txt"];
    return readAnswer(await omp(args, { cwd: dir, timeout }), plan.provider, model);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
