// Math in AI-written text: $…$ inline and $$…$$ display, found by pandoc's rules and drawn with
// KaTeX (vendor/katex, loaded the first time a page shows math). The parser and the spoken form
// need no DOM, so the tests (npm test) and the pipeline use them too.

/**
 * Splits text into plain and math parts by pandoc's rules: an opening $ is followed by a non-space;
 * a closing $ follows a non-space and isn't followed by a digit, so "$5 and $10" stays text. \$ is a
 * literal $, `code` spans are left as they are, $$…$$ is display math, and a $ with no partner is
 * plain text. Returns [{ text } | { tex, display }].
 */
export function splitMath(s) {
  s = String(s ?? "");
  const out = [];
  let buf = "";
  const flush = () => { if (buf) out.push({ text: buf }); buf = ""; };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === "\\" && s[i + 1] === "$") { buf += "$"; i += 2; continue; }
    if (c === "`") {
      const j = s.indexOf("`", i + 1);
      if (j > i) { buf += s.slice(i, j + 1); i = j + 1; continue; }
    }
    if (c === "$" && s[i + 1] === "$") {
      const j = s.indexOf("$$", i + 2), tex = j > 0 ? s.slice(i + 2, j).trim() : "";
      if (tex) { flush(); out.push({ tex, display: true }); i = j + 2; } else { buf += "$$"; i += 2; }
      continue;
    }
    if (c === "$") {
      const j = closing(s, i + 1);
      if (j > 0) { flush(); out.push({ tex: s.slice(i + 1, j), display: false }); i = j + 1; continue; }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

/** Where the inline math opened just before `from` closes, or -1. */
function closing(s, from) {
  if (from >= s.length || /\s/.test(s[from])) return -1;
  for (let j = from; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }                         // \$ (and any other escape) inside math
    if (s[j] === "\n" && s[j + 1] === "\n") return -1;            // math never spans a blank line
    if (s[j] === "$" && j > from && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] ?? "")) return j;
  }
  return -1;
}

/**
 * Repairs a slip the writer AI makes: a line break just inside the math, "($\n\Delta S > 0\n$)",
 * which would leave a space after the opening $ (or before the closing one) and the math unread.
 */
export const tidyMath = (s) => String(s ?? "").replace(/\$\n+(?=\\)/g, "$").replace(/(\S)\n+\$(?=[\s).,;:!?]|$)/g, "$1$");

/** Applies tidyMath to every string in a JSON-like value (an AI answer), returning a copy. */
export const tidyAll = (v) => (typeof v === "string" ? tidyMath(v) : Array.isArray(v) ? v.map(tidyAll)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidyAll(x)])) : v);

const SAY = { times: "times", cdot: "times", approx: "about", sim: "about", le: "at most", leq: "at most", ge: "at least", geq: "at least",
  neq: "not equal to", ne: "not equal to", pm: "plus or minus", to: "to", infty: "infinity", sum: "the sum of", prod: "the product of",
  partial: "partial", nabla: "nabla", sqrt: "the square root of", log: "log", exp: "exp", propto: "proportional to", in: "in",
  rightarrow: "to", leftarrow: "from", mid: "given", ldots: "and so on", cdots: "and so on", AA: "angstrom" };
const SKIP = new Set(["left", "right", "big", "Big", "bigl", "bigr", "displaystyle", "quad", "qquad", "mathrm", "mathbf", "mathit", "mathcal", "boldsymbol", "hat", "bar", "tilde", "vec"]);

/** Math read aloud: "$1.38 \times 10^{-23}\text{ J/K}$" → "1.38 times 10 to the -23 J/K". */
export function mathSpeech(tex) {
  return String(tex)
    .replace(/\\(?:text|operatorname|textrm|textit|textbf)\{([^}]*)\}/g, " $1 ")
    .replace(/\^\s*\{?\\circ\}?/g, " degrees ")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, " $1 over $2 ")
    .replace(/\^\{([^}]*)\}|\^(\w)/g, (_, a, b) => ` to the ${a ?? b} `)
    .replace(/\\([A-Za-z]+)/g, (_, w) => (SKIP.has(w) ? " " : ` ${SAY[w] ?? w} `))
    .replace(/\\[,;:! ]/g, " ")
    .replace(/</g, " less than ").replace(/>/g, " greater than ").replace(/=/g, " equals ")
    .replace(/[{}_\\]/g, " ")
    .replace(/\s+/g, " ").trim();
}

/** Text with its math in a form to read aloud (Listen). */
export const speakable = (s) => splitMath(s).map((p) => p.text ?? mathSpeech(p.tex)).join("");

// ---------------------------------------------------------------- drawing (browser only)

let katexLoad = null;
const load = (el) => new Promise((resolve, reject) => { el.onload = resolve; el.onerror = reject; document.head.append(el); });

/** KaTeX and its stylesheet, fetched once, the first time a page has math. Null if they can't load. */
function loadKatex() {
  return (katexLoad ??= Promise.all([
    load(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "vendor/katex/katex.min.css" })),
    load(Object.assign(document.createElement("script"), { src: "vendor/katex/katex.min.js" })),
  ]).then(() => globalThis.katex ?? null, () => { katexLoad = null; return null; }));
}

/**
 * One formula: shown as its source at once, then drawn by KaTeX. Anything KaTeX can't draw (or
 * KaTeX not loading) leaves the source, so a formula never breaks the page.
 */
export function mathNode(tex, display = false) {
  const el = document.createElement("span");
  el.className = display ? "math display" : "math";
  el.textContent = display ? `$$${tex}$$` : `$${tex}$`;
  loadKatex().then((k) => {
    if (!k) return;
    const drawn = document.createElement("span");
    try { k.render(tex, drawn, { displayMode: display, throwOnError: true, strict: "ignore" }); } catch { return; }
    el.replaceChildren(...drawn.childNodes);
  });
  return el;
}

/**
 * Keeps a short inline formula on one line with what touches it, "(2.5 kJ/mol)" or "CD8⁺", so a
 * line never starts with ")" or "." after it. A long formula is left free to break inside, which
 * KaTeX allows at its operators. Takes and returns strings and nodes, for h().
 */
export function glue(parts) {
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!(p instanceof Node && p.className === "math" && p.textContent.length <= 48)) { out.push(p); continue; }
    const prev = typeof out.at(-1) === "string" ? out.pop() : "", next = typeof parts[i + 1] === "string" ? parts[i + 1] : "";
    const before = /\S*$/.exec(prev)[0], after = /^\S*/.exec(next)[0];
    if (prev.length > before.length) out.push(prev.slice(0, prev.length - before.length));
    if (!before && !after) { out.push(p); continue; }
    const span = document.createElement("span");
    span.className = "nobr";
    span.append(before, p, after);
    out.push(span);
    if (after) { out.push(next.slice(after.length)); i++; }
  }
  return out;
}

/** Text with its math drawn: strings and math nodes, for h(). */
export const mathText = (s) => (s == null ? s : glue(splitMath(s).map((p) => p.text ?? mathNode(p.tex, p.display))));
