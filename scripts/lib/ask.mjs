// One request to a model for the lesson writer (lessons.mjs): the first model in a list
// that returns parseable JSON wins. Every call is priced and guarded by the cost ledger (in chat(),
// ledger.mjs): a model the month's budget can't afford is skipped, and when none is left the run
// stops (Budget). A model out of its daily quota (429 per day) is dropped for the run; "high demand"
// (503) is retried (in chat()) and, if every model is busy, the whole list is tried once more after a pause.
import { chat, parseJSON, redact, clearBusy } from "./papers.mjs";
import { Budget } from "./ledger.mjs";
import { tidyAll } from "../../js/math.js";

/**
 * JSON from a model, forgiving the slips models make in long answers: LaTeX backslashes left
 * unescaped (\frac, \lambda, \text, whose \f, \t, \b would otherwise read as control characters),
 * quotation marks and line breaks left unescaped inside a text, trailing commas, and anything
 * written after the object.
 */
export function lenientJSON(text) {
  try { return parseJSON(fixEscapes(text)); } catch { /* repair below */ }
  return JSON.parse(repaired(fixEscapes(text)));
}
/** The first complete object in `s`, with the quotes and line breaks inside its texts escaped and trailing commas dropped. */
function repaired(s) {
  let out = "", depth = 0, inText = false;
  for (let i = s.indexOf("{"); i >= 0 && i < s.length; i++) {
    const c = s[i];
    if (inText) {
      if (c === "\\") { out += c + (s[++i] ?? ""); continue; }
      if (c === "\n") { out += "\\n"; continue; }
      if (c === "\r" || c === "\t") { out += " "; continue; }
      if (c === "\"") {
        // A quote ends the text only where JSON can go on: before } ] : or a comma that a new item follows.
        if (/^\s*([}\]:]|,\s*["{[\d\-}\]tfn]|$)/.test(s.slice(i + 1, i + 60))) inText = false;
        else { out += "\\\""; continue; }
      }
      out += c;
      continue;
    }
    if (c === "\"") inText = true;
    if (c === "," && /^\s*[}\]]/.test(s.slice(i + 1, i + 60))) continue;
    out += c;
    if (c === "{" || c === "[") depth++;
    if ((c === "}" || c === "]") && --depth === 0) break;
  }
  return out;
}

/**
 * Backslashes made valid JSON: an escaped backslash (\\) and \" \/ \uXXXX stay; \b \f \n \r \t stay
 * unless they start a LaTeX command (\beta, \frac, \nabla, \rho, \theta, …); any other backslash
 * (\lambda, \sum, \mathbb) is doubled. A single left-to-right pass, so "\\lambda" isn't doubled twice.
 */
const LATEX_BFNRT = /^(beta|bar|binom|bf|big[glr]?|Big[glr]?|boldsymbol|bullet|bmod|bot|frac|forall|flat|nabla|nu|neq|ne|not|nonumber|newline|neg|notin|rho|right\w*|rangle|rm|rceil|rfloor|theta|tau|text\w*|times|top|to|tilde|tfrac|tanh|tr|triangle\w*)(?![a-zA-Z])/;
export function fixEscapes(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== "\\") { out += c; continue; }
    const n = text[i + 1] ?? "";
    if (n === "\\" || n === "\"" || n === "/") { out += c + n; i++; continue; }
    if (n === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6)) && !/[a-zA-Z]/.test(text[i + 6] ?? "")) { out += c; continue; }
    if ("bfnrt".includes(n) && n !== "" && !LATEX_BFNRT.test(text.slice(i + 1, i + 16))) { out += c; continue; }
    out += "\\\\";
  }
  return out;
}

/** \( … \) and \[ … \] math becomes $ … $ and $$ … $$ (the app reads dollar delimiters). */
export const dollars = (v) => (typeof v === "string" ? v.replace(/\\\((.+?)\\\)/g, (_, x) => `$${x.trim()}$`).replace(/\\\[([\s\S]+?)\\\]/g, (_, x) => `$$${x.trim()}$$`)
  : Array.isArray(v) ? v.map(dollars) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dollars(x)])) : v);

/** Asks `models` in order; returns { out, model, tokens }. Throws Budget when the budget affords none of them. */
export async function ask(label, prompt, models, { maxTokens = 32000, effort = "medium", session } = {}) {
  const errors = [];
  let budget = null;
  for (let round = 1; round <= 2; round++) {
    if (round === 2) {
      if (!errors.length || !errors.some((e) => / 503 |high demand|overloaded|UNAVAILABLE/i.test(e)) || !errors.every((e) => / 503 |high demand|overloaded|UNAVAILABLE|skipped/i.test(e))) break;
      console.warn(`  ${label}: every model is busy; trying again in 2 minutes`);
      await new Promise((r) => setTimeout(r, 120_000));
      clearBusy();
      errors.length = 0;
    }
    for (const model of models) {
      for (let tryN = 1; tryN <= 2; tryN++) {
        const t0 = Date.now();
        let text, usage, cost, free;
        try { ({ text, usage, usd: cost, free } = await chat(model, [{ role: "user", content: prompt }], { maxTokens, effort, session, timeout: 7 * 60 * 1000 })); }
        catch (e) {
          if (e instanceof Budget) budget = e;
          const msg = redact(e.message); errors.push(`${model}: ${msg}`); console.warn(`  ${label}: ${model}: ${msg}`); break;
        }
        try {
          const out = tidyAll(dollars(lenientJSON(text)));
          console.log(`  ${label}: ${model}${free ? " (free key)" : ""}, ${usage?.total_tokens ?? "?"} tokens, $${cost.toFixed(4)}, ${Math.round((Date.now() - t0) / 1000)}s`);
          return { out, model: free ? `free:${model.replace(/^free:/, "")}` : model, tokens: usage?.total_tokens ?? null };
        } catch (e) { errors.push(`${model}: ${e.message}`); console.warn(`  ${label}: ${model}: unreadable JSON (${e.message})${tryN === 1 ? ", trying again" : ""}`); }
      }
    }
  }
  if (budget) throw new Budget(redact(`${budget.message}${errors.length > 1 ? ` (${errors.join("; ")})` : ""}`));
  throw new Error(redact(errors.join("; ")));
}
