// Deterministic numeric check of worked and faded examples, no DOM: scripts/lessons.mjs runs it
// before publishing, and the app uses answerMatches for typed answers. Each step that computes
// something carries an arithmetic expression and the value the writer claims; this recomputes
// every expression from the example's inputs and earlier named steps
// and reports any value that doesn't match. The expression language is deliberately tiny and safe
// (no eval): numbers, names, + - * / ^, parentheses, and log, ln, log2, log10, exp, sqrt, abs, min,
// max, round.

const FUNCS = {
  log: Math.log, ln: Math.log, log2: Math.log2, log10: Math.log10, exp: Math.exp, sqrt: Math.sqrt, abs: Math.abs,
  min: Math.min, max: Math.max, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
};

function tokens(src) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d*)?(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|([A-Za-z_]\w*)|(\*\*|[-+*/^(),]))/y;
  let i = 0;
  src = String(src);
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`can't read "${src.slice(i, i + 12)}"`);
    i = re.lastIndex;
    out.push(m[1] != null ? { t: "num", v: Number(m[1]) } : m[2] != null ? { t: "id", v: m[2] } : { t: "op", v: m[3] === "**" ? "^" : m[3] });
  }
  return out;
}

/** Evaluates an arithmetic expression with names from `scope`. Throws on unknown names or bad syntax. */
export function evaluate(src, scope = {}) {
  const ts = tokens(src);
  let p = 0;
  const peek = () => ts[p], take = () => ts[p++];
  const expect = (v) => { const t = take(); if (!t || t.v !== v) throw new Error(`expected "${v}"`); };
  function expr() {
    let v = term();
    while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) v = take().v === "+" ? v + term() : v - term();
    return v;
  }
  function term() {
    let v = unary();
    while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) v = take().v === "*" ? v * unary() : v / unary();
    return v;
  }
  function unary() {
    if (peek()?.t === "op" && (peek().v === "-" || peek().v === "+")) return take().v === "-" ? -unary() : unary();
    return power();
  }
  function power() {
    const base = atom();
    if (peek()?.t === "op" && peek().v === "^") { take(); return base ** unary(); }   // right-associative
    return base;
  }
  function atom() {
    const t = take();
    if (!t) throw new Error("unexpected end");
    if (t.t === "num") return t.v;
    if (t.t === "op" && t.v === "(") { const v = expr(); expect(")"); return v; }
    if (t.t === "id") {
      if (peek()?.t === "op" && peek().v === "(") {
        const f = FUNCS[t.v];
        if (!f) throw new Error(`unknown function ${t.v}`);
        take();
        const args = [expr()];
        while (peek()?.v === ",") { take(); args.push(expr()); }
        expect(")");
        return f(...args);
      }
      if (!(t.v in scope)) throw new Error(`unknown name ${t.v}`);
      return scope[t.v];
    }
    throw new Error(`unexpected "${t.v}"`);
  }
  const v = expr();
  if (p < ts.length) throw new Error(`unexpected "${ts[p].v}"`);
  if (!Number.isFinite(v)) throw new Error("not a finite number");
  return v;
}

/** Half a unit in the last decimal place written: 100 → 0.5, 0.37 → 0.005, 2.5e-3 → 0.00005. */
function halfUlp(x) {
  const s = String(x);
  const [mant, exp = "0"] = s.toLowerCase().split("e");
  const dec = (mant.split(".")[1] ?? "").length - Number(exp);
  return 0.5 * 10 ** -dec;
}
/** Whether `claimed` matches `computed`: within `rel`, or within the rounding of the digits written. */
export const close = (computed, claimed, rel = 0.01) =>
  Math.abs(computed - claimed) <= Math.max(1e-12, rel * Math.abs(computed), halfUlp(claimed) * 1.0001);

/** Checks a list of steps in order; named steps join the scope. Returns problems as strings. */
function checkSteps(steps, scope, where, out) {
  (steps ?? []).forEach((s, i) => {
    if (s?.expr == null) return;
    try {
      const v = evaluate(s.expr, scope);
      if (!close(v, s.value)) out.push(`${where}[${i}]: ${s.expr} = ${round(v)}, but the step says ${s.value}`);
      if (s.name) scope[s.name] = s.value;     // later steps build on the stated (now verified) value
    } catch (err) { out.push(`${where}[${i}]: ${s.expr}: ${err.message}`); }
  });
}
const round = (x) => Number(x.toPrecision(6));

/**
 * Every computed number in a lesson's worked and faded examples, recomputed. Returns
 * { ok, checked, problems: [string] }. A worked example or faded example with no expressions at
 * all is a problem too: the check would prove nothing.
 */
export function checkNumbers(doc) {
  const problems = [];
  let checked = 0;
  (doc.blocks ?? []).forEach((b, i) => {
    const where = `blocks[${i}]`;
    if (b.type === "workedExample") {
      const scope = { ...(b.inputs ?? {}) };
      const n = (b.steps ?? []).filter((s) => s.expr != null).length;
      if (!n) problems.push(`${where}: the worked example has no computed steps (expr and value)`);
      checked += n;
      checkSteps(b.steps, scope, `${where}.steps`, problems);
    } else if (b.type === "fadedExample") {
      const scope = { ...(b.inputs ?? {}) };
      checked += (b.suppliedSteps ?? []).filter((s) => s.expr != null).length;
      checkSteps(b.suppliedSteps, scope, `${where}.suppliedSteps`, problems);
      (b.missingSteps ?? []).forEach((m, j) => {
        checked++;
        try {
          const v = evaluate(m.expr, scope);
          if (!close(v, m.answer)) problems.push(`${where}.missingSteps[${j}]: ${m.expr} = ${round(v)}, but the answer says ${m.answer}`);
          if (m.name) scope[m.name] = m.answer;
        } catch (err) { problems.push(`${where}.missingSteps[${j}]: ${m.expr}: ${err.message}`); }
      });
    }
  });
  return { ok: problems.length === 0, checked, problems };
}

/** Whether a learner's typed answer matches a missing step's answer (relative tolerance, default 2%). */
export const answerMatches = (typed, step) => {
  const v = Number(String(typed).replace(/[, ]/g, ""));
  return Number.isFinite(v) && close(v, step.answer, step.tolerance ?? 0.02);
};
