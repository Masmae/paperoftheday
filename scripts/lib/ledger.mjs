// The Gemini cost ledger, shared by every workflow run. GEMINI_API_KEY is a paid key: every call is
// billed, so every call to it is priced from its usage tokens and refused beforehand when its worst
// case (the prompt plus max_tokens of output, all at the model's prices) could take the month over
// the budget (AI_MONTHLY_BUDGET_USD, default $8). $3 of it (AI_PAPER_RESERVE_USD) is kept for the
// daily paper: the lesson writers stop at budget − reserve. Calls through the optional free-tier key
// (GEMINI_FREE_KEY) and to OpenCode Go (a fixed subscription that can't charge money) cost nothing
// here and are only counted (Go calls apart, in `go`).
//
// Each run writes its own small file, data/ledger/<UTC day>-<task>-<run>.json, after every call, so
// two runs committing at once never conflict and a run that dies still leaves its spend. A month's
// spend is the sum of that month's files (UTC; it starts again on the 1st). Older files are removed.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";

const DIR = new URL("../../data/ledger/", import.meta.url);

// USD per million tokens. Thinking is billed as output. Any model not listed is priced as Carbon.
export const PRICES = {
  "gemini-4-carbon": { in: 4.0, out: 20.0 },
  "gemini-4-neon": { in: 3.0, out: 15.0 },
  "gemini-helium": { in: 1.5, out: 7.5 },
  "gemini-4-hydrogen": { in: 1.5, out: 7.5 },
  "gemini-3.8-flash": { in: 0.75, out: 3.75 },
  "gemini-3.6-flash": { in: 0.75, out: 3.75 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5 },
};
export const priceOf = (model) => PRICES[model] ?? PRICES["gemini-4-carbon"];

/** The cost of a call from its usage; output is everything beyond the prompt (answer and thinking). */
export function costOf(model, usage) {
  const p = priceOf(model);
  const input = usage?.prompt_tokens ?? 0;
  const output = Math.max((usage?.total_tokens ?? 0) - input, usage?.completion_tokens ?? 0);
  return (input * p.in + output * p.out) / 1e6;
}

/** The most a call can cost: the prompt at ~3 characters a token (an overestimate) and the full max_tokens as output. */
export const worstCase = (model, promptChars, maxTokens) => (Math.ceil(promptChars / 3) * priceOf(model).in + maxTokens * priceOf(model).out) / 1e6;

export class Budget extends Error {}

/** A dollar amount from the environment. A malformed one is an error: NaN would switch the guard off. */
function usdFrom(name, fallback) {
  const v = Number(process.env[name] || fallback);
  if (!Number.isFinite(v) || v < 0) throw new Error(`${name} must be a plain number of dollars, like 8.00`);
  return v;
}
export const budgetUSD = () => usdFrom("AI_MONTHLY_BUDGET_USD", 8);
export const paperReserveUSD = () => usdFrom("AI_PAPER_RESERVE_USD", 3);
/** The daily paper (curator and summaries) may use the whole budget; everything else only what the paper's reserve leaves. */
export const poolOf = (task) => (task === "daily" || task === "summary" ? "paper" : "lessons");
export const monthOf = (t = new Date()) => t.toISOString().slice(0, 7);
const money = (x) => `$${x.toFixed(2)}`;

/** Spend already recorded for `month` (YYYY-MM) by all runs' files: { usd, calls, pools, models }. */
export function spentIn(month, dir = DIR) {
  const out = { usd: 0, calls: 0, pools: { paper: 0, lessons: 0 }, models: {} };
  let files = [];
  try { files = readdirSync(dir).filter((f) => f.startsWith(`${month}-`) && f.endsWith(".json")); } catch { return out; }
  for (const f of files) {
    try {
      const r = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
      const usd = r.usd ?? 0;
      out.usd += usd;
      out.calls += r.calls ?? r.total ?? 0;
      out.pools[r.pool ?? poolOf(r.task)] += usd;
      for (const [m, v] of Object.entries(r.models ?? {})) if (typeof v === "object") out.models[m] = (out.models[m] ?? 0) + (v.usd ?? 0);
    } catch { /* a broken file counts as nothing */ }
  }
  return out;
}

let active = null;
/** The ledger chat() charges: the run's, or (if a script opened none) one for task "other" in the lessons pool. */
export const currentLedger = () => (active ??= openLedger("other"));

/**
 * Starts this run's ledger under `task` ("daily", "summary", "lessons", "briefs", "outline"…) and
 * makes it the one chat() charges. Returns { guard, record, spent, mine, report }.
 */
export function openLedger(task, { dir = DIR, now = new Date(), budget = budgetUSD(), reserve = paperReserveUSD() } = {}) {
  const month = monthOf(now), day = now.toISOString().slice(0, 10), pool = poolOf(task);
  const run = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}-${process.pid}` : `local-${now.getTime()}`;
  const file = new URL(`${day}-${task}-${run}.json`, dir);
  const prior = spentIn(month, dir);
  const mine = { day, month, task, pool, run, usd: 0, calls: 0, go: 0, in: 0, out: 0, allowance: 0, models: {} };
  const total = () => prior.usd + mine.usd;
  const poolSpent = () => prior.pools[pool] + mine.usd;
  const cap = pool === "paper" ? budget : budget - reserve;
  mkdirSync(dir, { recursive: true });
  prune(dir, now);
  const ledger = {
    task, pool, budget, cap,
    /** Throws Budget unless a paid call that may cost `estimate` keeps the month within the budget (and lessons within theirs). */
    guard(model, estimate) {
      if (total() + estimate > budget) throw new Budget(`the month's AI budget is used: ${money(total())} of ${money(budget)} spent, and ${model} could cost up to ${money(estimate)}`);
      if (pool !== "paper" && poolSpent() + estimate > cap) throw new Budget(`the lessons' share of the month's AI budget is used: ${money(poolSpent())} of ${money(cap)} (${money(reserve)} kept for the daily paper), and ${model} could cost up to ${money(estimate)}`);
    },
    /** Counts one call; `usd` is 0 for the free-tier key and OpenCode Go (`go`). */
    record(model, usd, { free = false, go = false, usage = null, list = null } = {}) {
      const m = (mine.models[model] ??= { calls: 0, free: 0, usd: 0, in: 0, out: 0 });
      // OpenCode Go reports what each request took from the plan (usage.opencode).
      if (go) { m.allowance = (m.allowance ?? 0) + Number(usage?.opencode?.allowance ?? 0); m.list = (m.list ?? 0) + Number(usage?.opencode?.list_cost ?? 0); }
      if (list != null) m.list = (m.list ?? 0) + list;     // the ChatGPT plan: what the call would have cost by the token
      m.calls++; if (free) m.free++;
      m.usd += usd; m.in += usage?.prompt_tokens ?? 0; m.out += Math.max(0, (usage?.total_tokens ?? 0) - (usage?.prompt_tokens ?? 0));
      mine.calls++; mine.usd += usd; if (go) mine.go++;
      mine.in += usage?.prompt_tokens ?? 0; mine.out += Math.max(0, (usage?.total_tokens ?? 0) - (usage?.prompt_tokens ?? 0));
      mine.allowance += Number(usage?.opencode?.allowance ?? 0);
      writeFileSync(file, JSON.stringify(mine) + "\n");
    },
    /** This month's spend by all runs, this one included. */
    spent: () => ({ month, usd: total(), budget, paper: prior.pools.paper + (pool === "paper" ? mine.usd : 0), lessons: prior.pools.lessons + (pool === "lessons" ? mine.usd : 0) }),
    mine: () => ({ ...mine }),
    /** One line for logs and the run summary. */
    report: () => `AI spend this month: ${money(total())} of ${money(budget)} (this run ${money(mine.usd)}, ${mine.calls} calls${mine.go ? `, ${mine.go} of them on OpenCode Go at $0` : ""}; lessons ${money(prior.pools.lessons + (pool === "lessons" ? mine.usd : 0))} of ${money(budget - reserve)})`,
  };
  active = ledger;
  return ledger;
}

/** Keeps this month's and last month's files. */
function prune(dir, now) {
  const keep = monthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
  try { for (const f of readdirSync(dir)) if (/^\d{4}-\d{2}-\d{2}-/.test(f) && f.slice(0, 7) < keep) rmSync(new URL(f, dir)); } catch { /* nothing to prune */ }
}
