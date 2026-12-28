// One request to a model for the lesson writers (lessons.mjs, briefs.mjs): the first model in a list
// that returns parseable JSON wins. Every request is counted in the daily ledger (ledger.mjs), and
// each model has its own daily cap there (MODEL_CAPS), so lessons never use the daily paper's share.
// A model out of its daily quota (429 per day) is dropped for the run; "high demand" (503) is
// retried (in chat()) and, if every model is busy, the whole list is tried once more after a pause.
import { chat, parseJSON, redact, clearBusy } from "./papers.mjs";
import { tidyAll } from "../../js/math.js";

export class Budget extends Error {}

// Requests a day the lesson writers may send to each model (the paper runs keep the rest). Override
// with MODEL_CAPS='{"gemini-helium": 30}'. Models not listed have no cap of their own.
export const MODEL_CAPS = {
  "gemini-helium": 40, "gemini-4-hydrogen": 40, "gemini-3.8-flash": 22, "gemini-3.6-flash": 18, "gemini-3.5-flash": 18, "gemini-3.5-flash-lite": 420,
  ...JSON.parse(process.env.MODEL_CAPS || "{}"),
};

let ledger = null;
export const setLedger = (l) => { ledger = l; };
export const RESERVE = 40;              // requests a day left for the paper runs, across all models

/**
 * JSON from a model, forgiving the slips models make in long answers: LaTeX backslashes left
 * unescaped (\frac, \lambda, \text, whose \f, \t, \b would otherwise read as control characters)
 * and trailing commas.
 */
export function lenientJSON(text) {
  const latex = text.replace(/(?<!\\)\\(frac|beta|bar|bf|binom|big[lr]?|boldsymbol|bullet|times|theta|tau|text\w*|tilde|top|to|tfrac|nu|nabla|neq|ne|not|rho|right\w*|rangle|rm|log|ln)(?![A-Za-z])/g, "\\\\$1");
  try { return parseJSON(latex); } catch { /* repair below */ }
  const body = latex.slice(latex.indexOf("{"), latex.lastIndexOf("}") + 1)
    .replace(/\\u(?![0-9a-fA-F]{4})/g, "\\\\u")
    .replace(/\\(?!["\\/bfnrtu])/g, "\\\\")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(body);
}

/** \( … \) and \[ … \] math becomes $ … $ and $$ … $$ (the app reads dollar delimiters). */
export const dollars = (v) => (typeof v === "string" ? v.replace(/\\\((.+?)\\\)/g, (_, x) => `$${x.trim()}$`).replace(/\\\[([\s\S]+?)\\\]/g, (_, x) => `$$${x.trim()}$$`)
  : Array.isArray(v) ? v.map(dollars) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dollars(x)])) : v);

/** Asks `models` in order; returns { out, model, tokens }. Throws Budget when the day's allowance is used. */
export async function ask(label, prompt, models, { maxTokens = 32000, effort = "medium" } = {}) {
  const errors = [];
  for (let round = 1; round <= 2; round++) {
    if (round === 2) {
      if (!errors.length || !errors.some((e) => / 503 |high demand|overloaded|UNAVAILABLE/i.test(e)) || !errors.every((e) => / 503 |high demand|overloaded|UNAVAILABLE|skipped/i.test(e))) break;
      console.warn(`  ${label}: every model is busy; trying again in 2 minutes`);
      await new Promise((r) => setTimeout(r, 120_000));
      clearBusy();
      errors.length = 0;
    }
    for (const model of models) {
      if (ledger.left(RESERVE) <= 0) throw new Budget(`daily allowance reached (${ledger.used()} requests)`);
      if (MODEL_CAPS[model] != null && ledger.usedBy(model) >= MODEL_CAPS[model]) { errors.push(`${model}: skipped, its daily cap for lessons (${MODEL_CAPS[model]}) is used`); continue; }
      for (let tryN = 1; tryN <= 2; tryN++) {
        const t0 = Date.now();
        let text, usage;
        try { ({ text, usage } = await chat(model, [{ role: "user", content: prompt }], { maxTokens, effort, timeout: 7 * 60 * 1000 })); }
        catch (e) { const msg = redact(e.message); errors.push(`${model}: ${msg}`); console.warn(`  ${label}: ${model}: ${msg}`); break; }
        try {
          const out = tidyAll(dollars(lenientJSON(text)));
          console.log(`  ${label}: ${model}, ${usage?.total_tokens ?? "?"} tokens, ${Math.round((Date.now() - t0) / 1000)}s`);
          return { out, model, tokens: usage?.total_tokens ?? null };
        } catch (e) { errors.push(`${model}: ${e.message}`); console.warn(`  ${label}: ${model}: unreadable JSON (${e.message})${tryN === 1 ? ", trying again" : ""}`); }
      }
    }
  }
  throw new Error(redact(errors.join("; ")));
}
