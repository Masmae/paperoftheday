// The daily Gemini request ledger, shared by every workflow run. Each run writes its own small file,
// data/ledger/<day>-<task>-<run>.json, so two runs committing at once never conflict; a day's total
// is the sum of that day's files. The day is Pacific time, when Gemini's daily allowance resets.
// Every request actually sent counts, retries and rejected answers included (lib/papers.mjs calls
// the hook per attempt). Files older than 30 days are removed.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { setRequestHook } from "./papers.mjs";

const DIR = new URL("../../data/ledger/", import.meta.url);
export const DAILY_CAP = Number(process.env.GEMINI_DAILY_CAP || 900);       // stop below this many requests a day
export const pacificDay = (t = new Date()) => t.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

/** Requests already counted for `day` by all runs' files: { total, models, tasks }. */
export function usedOn(day, dir = DIR) {
  const out = { total: 0, models: {}, tasks: {} };
  let files = [];
  try { files = readdirSync(dir).filter((f) => f.startsWith(`${day}-`) && f.endsWith(".json")); } catch { return out; }
  for (const f of files) {
    try {
      const r = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
      out.total += r.total ?? 0;
      out.tasks[r.task] = (out.tasks[r.task] ?? 0) + (r.total ?? 0);
      for (const [m, n] of Object.entries(r.models ?? {})) out.models[m] = (out.models[m] ?? 0) + n;
    } catch { /* a broken file counts as nothing */ }
  }
  return out;
}

/**
 * Starts counting this run's requests under `task` ("daily", "lessons", "club"…). The run's file is
 * written after every request, so a run that dies still leaves its count. Returns
 * { count, used(), left(reserve) }: used() is today's total including this run.
 */
export function openLedger(task, dir = DIR) {
  const day = pacificDay();
  const run = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}` : `local-${Date.now()}`;
  const file = new URL(`${day}-${task}-${run}.json`, dir);
  const prior = usedOn(day, dir);
  const before = prior.total;
  const mine = { day, task, run, total: 0, models: {} };
  mkdirSync(dir, { recursive: true });
  const save = () => writeFileSync(file, JSON.stringify(mine) + "\n");
  const count = (model) => { mine.total++; mine.models[model] = (mine.models[model] ?? 0) + 1; save(); };
  setRequestHook(count);
  prune(dir, day);
  return {
    count,
    used: () => before + mine.total,
    left: (reserve = 0) => DAILY_CAP - reserve - before - mine.total,
    /** Today's requests to one model, by every run (for the per-model caps). */
    usedBy: (model) => (prior.models[model] ?? 0) + (mine.models[model] ?? 0),
    mine: () => ({ ...mine }),
  };
}

function prune(dir, day) {
  const cutoff = new Date(`${day}T12:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const keep = cutoff.toISOString().slice(0, 10);
  try { for (const f of readdirSync(dir)) if (/^\d{4}-\d{2}-\d{2}-/.test(f) && f.slice(0, 10) < keep) rmSync(new URL(f, dir)); } catch { /* nothing to prune */ }
}
