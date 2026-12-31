// One request to a model for the lesson writer (lessons.mjs): the first model in a list
// that returns parseable JSON wins. Every call is priced and guarded by the cost ledger (in chat(),
// ledger.mjs): a model the month's budget can't afford is skipped, and when none is left the run
// stops (Budget). A model out of its daily quota (429 per day) is dropped for the run; "high demand"
// (503) is retried (in chat()) and, if every model is busy, the whole list is tried once more after a pause.
import { mkdirSync, writeFileSync } from "node:fs";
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
const STRING_ENDS = /^\s*([}\]:]|,\s*["{[\d\-}\]tfn]|$)/;     // what follows a quote that really ends a text
/**
 * The object in `s`, written out again as valid JSON: quotes and line breaks inside texts escaped,
 * commas put where they belong, brackets that were forgotten closed, and stray ones dropped.
 * Throws (via JSON.parse) on what it can't make sense of.
 */
function repaired(s) {
  let out = "", prev = "open", from = 0;       // prev: open | value | key | colon; from: where the latest value of a key begins in `out`
  const stack = [], match = { "}": "{", "]": "[" }, closer = { "{": "}", "[": "]" };
  const top = () => stack.at(-1);
  const item = () => { if (prev === "value") out += ","; };
  for (let i = s.indexOf("{"); i >= 0 && i < s.length; i++) {
    const c = s[i];
    if (/[\s,]/.test(c)) continue;
    if (c === ":") { out += c; prev = "colon"; from = out.length; continue; }
    if (c === "{" || c === "[") {
      // An object can't follow a value inside an object: the one before it, in a list, was never closed.
      if (c === "{" && prev === "value" && top() === "{" && stack.at(-2) === "[") out += closer[stack.pop()];
      item(); out += c; stack.push(c); prev = "open"; continue;
    }
    if (c === "}" || c === "]") {
      // The outermost object closed while more keys follow: one bracket too many.
      if (stack.length === 1 && /^\s*,?\s*"[A-Za-z]\w*"\s*:/.test(s.slice(i + 1, i + 80))) continue;
      if (!stack.includes(match[c])) continue;
      while (top() !== match[c]) out += closer[stack.pop()];
      out += c; stack.pop(); prev = "value";
      if (!stack.length) break;
      continue;
    }
    if (c === "\"") {
      let text = "";
      for (i++; i < s.length; i++) {
        const t = s[i];
        if (t === "\\") { text += t + (s[++i] ?? ""); continue; }
        if (t === "\"") { if (STRING_ENDS.test(s.slice(i + 1, i + 60))) break; text += "\\\""; continue; }
        text += t === "\n" ? "\\n" : t < " " ? " " : t;
      }
      const isKey = prev !== "colon" && /^\s*:/.test(s.slice(i + 1, i + 20));
      // A key can't stand in a list: the list was never closed.
      if (isKey) while (top() === "[" && stack.length > 1) { out += closer[stack.pop()]; prev = "value"; }
      // A second text for one key ("choices": "a", "b"]): its list was never opened.
      if (!isKey && prev === "value" && top() === "{" && out[from] === "\"") { out = `${out.slice(0, from)}[${out.slice(from)}`; stack.push("["); }
      item(); out += `"${text}"`; prev = isKey ? "key" : "value";
      continue;
    }
    const literal = s.slice(i).match(/^(-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null)/)?.[0];
    if (!literal) { out += c; break; }         // not JSON: let JSON.parse say so
    item(); out += literal; prev = "value"; i += literal.length - 1;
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
    // Four hex digits with a number among them are a character (Box\u2013Muller), not a LaTeX command.
    if (n === "u" && /^(?=.*\d)[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) { out += c; continue; }
    if ("bfnrt".includes(n) && n !== "" && !LATEX_BFNRT.test(text.slice(i + 1, i + 16))) { out += c; continue; }
    out += "\\\\";
  }
  return out;
}

/** Keys of the outermost object that a forgotten bracket left inside a nested one are moved back out. */
export function hoist(out, needs) {
  const lost = needs.filter((k) => out[k] == null);
  if (!lost.length) return out;
  const find = (v) => {
    if (!v || typeof v !== "object") return null;
    if (!Array.isArray(v) && v !== out && lost.every((k) => v[k] != null)) return v;
    for (const x of Object.values(v)) { const f = find(x); if (f) return f; }
    return null;
  };
  const at = find(out);
  if (at) for (const k of lost) { out[k] = at[k]; delete at[k]; }
  return out;
}

/** \( … \) and \[ … \] math becomes $ … $ and $$ … $$ (the app reads dollar delimiters). */
export const dollars = (v) => (typeof v === "string" ? v.replace(/\\\((.+?)\\\)/g, (_, x) => `$${x.trim()}$`).replace(/\\\[([\s\S]+?)\\\]/g, (_, x) => `$$${x.trim()}$$`)
  : Array.isArray(v) ? v.map(dollars) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dollars(x)])) : v);

/** Keeps an answer that couldn't be read, for a look at what went wrong (an artifact of the Lessons workflow). */
function keep(label, model, text) {
  if (!process.env.UNREADABLE_DIR) return;
  try { mkdirSync(process.env.UNREADABLE_DIR, { recursive: true }); writeFileSync(`${process.env.UNREADABLE_DIR}/${`${label}-${model}-${Date.now()}`.replace(/[^\w.-]+/g, "_")}.txt`, text); } catch { /* only a diagnostic */ }
}

/**
 * Asks `models` in order; returns { out, model, tokens }. An answer without one of the `needs` keys
 * is incomplete and counts as unreadable. Throws Budget when the budget affords none of the models.
 */
export async function ask(label, prompt, models, { maxTokens = 32000, effort = "medium", session, needs = [] } = {}) {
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
          const out = tidyAll(dollars(hoist(lenientJSON(text), needs)));
          const lost = needs.filter((k) => out[k] == null);
          if (lost.length) throw new Error(`incomplete: no ${lost.join(", ")}`);
          console.log(`  ${label}: ${model}${free ? " (free key)" : ""}, ${usage?.total_tokens ?? "?"} tokens, $${cost.toFixed(4)}, ${Math.round((Date.now() - t0) / 1000)}s`);
          return { out, model: free ? `free:${model.replace(/^free:/, "")}` : model, tokens: usage?.total_tokens ?? null };
        } catch (e) { keep(label, model, text); errors.push(`${model}: ${e.message}`); console.warn(`  ${label}: ${model}: unreadable JSON (${e.message})${tryN === 1 ? ", trying again" : ""}`); }
      }
    }
  }
  if (budget) throw new Budget(redact(`${budget.message}${errors.length > 1 ? ` (${errors.join("; ")})` : ""}`));
  throw new Error(redact(errors.join("; ")));
}
