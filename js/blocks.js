// The typed teaching components: explanation, diagram, check (feedback per choice), worked example,
// faded example, code drawer, transfer, apply to your work, explain-back, glossary terms and sources.
// Shared by the morning session, a lesson's own page, reference topics and journal club. Each
// interactive component takes `prior` (a saved answer, so a resumed session shows what you did) and
// reports answers through callbacks; nothing here stores anything.
import { h, icon, announce } from "./dom.js";
import { splitMath, mathNode, glue } from "./math.js";
import { rng, seedOf } from "./look.js";
import { answerMatches } from "./numeric.js";
import { diagram } from "./diagram.js";

export { diagram };

/** One line of text: **bold**, *italics*, `code` and $math$ (math set aside first, so * inside a formula isn't formatting). */
export function inline(s) {
  const math = [];
  const marked = splitMath(String(s ?? "")).map((p) => p.text ?? `\uE000${math.push(p) - 1}\uE001`).join("");
  const withMath = (t) => glue(t.split(/\uE000(\d+)\uE001/).map((x, i) => (i % 2 ? mathNode(math[x].tex, math[x].display) : x)));
  return marked.split(/(\*\*[^*]+\*\*|\*[^*\s](?:[^*]*[^*\s])?\*|`[^`]+`)/).filter(Boolean).map((part) =>
    part.startsWith("**") && part.endsWith("**") ? h("b", {}, withMath(part.slice(2, -2)))
      : part.length > 2 && part.startsWith("*") && part.endsWith("*") ? h("i", {}, withMath(part.slice(1, -1)))
        : part.startsWith("`") && part.endsWith("`") ? h("code", {}, part.slice(1, -1)) : withMath(part));
}

/** Paragraphs and "- " bullets of inline text, as DOM nodes (never HTML strings). */
export function rich(text) {
  return String(text ?? "").split(/\n\s*\n/).map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => /^[-•*] /.test(l))) return h("ul", { "data-hl": "" }, lines.map((l) => h("li", {}, inline(l.replace(/^[-•*] /, "")))));
    return h("p", { "data-hl": "" }, inline(lines.join(" ")));
  });
}

const STATUS = { established: "Established", assumption: "Modeling assumption", empirical: "Empirical finding", open: "Open question" };

/** Tappable glossary terms under a block: each shows its definition in place. */
function termRow(terms, glossary) {
  const known = (terms ?? []).map((t) => ({ t, g: glossary?.(t) })).filter((x) => x.g);
  if (!known.length) return null;
  const def = h("p", { class: "term-def", hidden: true, "aria-live": "polite" });
  let open = null;
  const btns = known.map(({ t, g }) => {
    const b = h("button", { class: "term", "aria-expanded": "false", onclick: () => {
      const same = open === b;
      btns.forEach((x) => x.setAttribute("aria-expanded", "false"));
      open = same ? null : b;
      def.hidden = same;
      if (!same) { b.setAttribute("aria-expanded", "true"); def.replaceChildren(h("b", {}, g.term), " ", ...inline(g.definition)); }
    } }, t);
    return b;
  });
  return h("div", { class: "terms" }, h("span", { class: "chips-label" }, "Terms"), btns, def);
}

/** An explanation block: its status label, the text, and its terms. */
export const explanation = (b, glossary) => h("section", { class: "block explanation" },
  b.status ? h("p", { class: `status ${b.status}` }, STATUS[b.status]) : null, ...rich(b.text), termRow(b.terms, glossary));

/** Feedback without the verdict the model often starts it with (the component says "Right." or "Not quite." itself). */
const clean = (t) => (t ? String(t).replace(/^\s*(not quite|correct|right|incorrect|wrong|exactly|yes|no)\s*[.!:,—-]\s*/i, "") : "");

/** Choices in an order fixed per question (so a resumed session looks the same), shuffled from the stored order. */
function order(n, key) {
  const r = rng(seedOf(key)), idx = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}

/**
 * A multiple-choice question with feedback for the chosen answer. `c` = { prompt, choices, answer,
 * feedbackByChoice?, explanation? }. `onAnswer({ choice, ok })` once. `prior` = { choice }.
 * `label` names it ("Predict", "Check"); `reveal` false hides which answer was right (a prediction keeps it for later).
 */
export function choice(c, { key, label = "Check", prior = null, onAnswer = () => {}, after = null } = {}) {
  const box = h("div", { class: "q", role: "group", "aria-label": label });
  const fb = h("div", { class: "explain", "aria-live": "polite" });
  const opts = [];
  const settle = (j, silent) => {
    box.dataset.answered = "1";
    const ok = j === c.answer;
    for (const o of opts) {
      o.el.disabled = true;
      if (o.j === c.answer) { o.el.classList.add("right"); o.mark.replaceChildren(icon("check")); }
      if (o.j === j) { o.note.textContent = ok ? "Your answer · right" : "Your answer"; if (!ok) { o.el.classList.add("wrong"); o.mark.replaceChildren(icon("cross")); } }
    }
    const said = clean(c.feedbackByChoice?.[j]), why = clean(c.feedbackByChoice?.[c.answer]);
    fb.replaceChildren(h("p", { class: ok ? "verdict good" : "verdict bad" }, ok ? "Right." : "Not quite."),
      said ? h("p", {}, inline(said)) : null,
      !ok ? h("p", { class: "also" }, h("b", {}, "The answer: "), inline(c.choices[c.answer].replace(/[.\s]+$/, "")), why ? [". ", inline(why)] : null) : null,
      c.explanation ? h("p", {}, inline(c.explanation)) : null, after);
    if (!silent) { announce(ok ? "Right." : "Not quite."); onAnswer({ choice: j, ok }); }
  };
  for (const j of order(c.choices.length, key ?? c.prompt)) {
    const mark = h("span", { class: "mark", "aria-hidden": "true" }), note = h("span", { class: "your" });
    const el = h("button", { class: "opt", onclick: () => { if (!box.dataset.answered) settle(j, false); } }, mark, h("span", { class: "otext" }, inline(c.choices[j])), note);
    opts.push({ el, j, mark, note });
  }
  box.append(h("p", { class: "q-label" }, label), h("p", { class: "qtext" }, inline(c.prompt)), ...opts.map((o) => o.el), fb);
  if (prior && Number.isInteger(prior.choice)) settle(prior.choice, true);
  return box;
}

/** An open question: think (optionally write), reveal the reference answer, rate yourself. onRate({ rating, ok, hinted, text }). */
export function openQuestion(q, { key, label = "Recall", prior = null, onRate = () => {}, placeholder = "Your answer (optional, stays on this device)" } = {}) {
  const box = h("div", { class: "q open", role: "group", "aria-label": label });
  const ta = h("textarea", { class: "field", rows: "3", placeholder, "aria-label": "Your answer" });
  ta.value = prior?.text ?? "";
  const out = h("div", { class: "explain", "aria-live": "polite" });
  const RATES = [["got", "Got it"], ["partly", "Partly"], ["missed", "Missed it"]];
  const showRates = (picked) => h("div", { class: "rate", role: "group", "aria-label": "How did you do?" },
    h("span", { class: "chips-label" }, "How did you do?"),
    RATES.map(([k, t]) => h("button", { class: "btn" + (picked === k ? " on" : ""), "aria-pressed": String(picked === k), disabled: !!picked, onclick: () => {
      const r = { rating: k, ok: k !== "missed", hinted: k === "partly", text: ta.value.trim() };
      out.querySelector(".rate").replaceWith(showRates(k));
      announce(`Saved: ${t}.`);
      onRate(r);
    } }, t)));
  const reveal = (picked) => {
    revealBtn.remove();
    ta.readOnly = true;
    out.replaceChildren(h("p", { class: "verdict" }, "Reference answer"), h("p", {}, inline(q.answer)), q.explanation ? h("p", { class: "also" }, inline(q.explanation)) : null,
      q.rubric?.length ? h("ul", { class: "rubric" }, q.rubric.map((r) => h("li", {}, inline(r)))) : null, showRates(picked));
  };
  const revealBtn = h("button", { class: "btn primary", onclick: () => reveal(null) }, "Reveal the answer");
  box.append(h("p", { class: "q-label" }, label), h("p", { class: "qtext" }, inline(q.prompt)), ta, revealBtn, out);
  if (prior?.rating) reveal(prior.rating);
  return box;
}

/** A review item: multiple choice or open. onDone({ ok, hinted, choice?, rating?, text? }). */
export const reviewItem = (it, { prior, onDone, label = "Recall" }) => (it.choices
  ? choice(it, { key: it.id, label, prior, onAnswer: (a) => onDone({ ...a, hinted: false }) })
  : openQuestion(it, { key: it.id, label, prior, onRate: onDone }));

/** A worked example: steps revealed one at a time (or all, when revisited). */
export function workedExample(b, { prior = null, onDone = () => {} } = {}) {
  const list = h("ol", { class: "steps-list" });
  let shown = 0;
  const result = h("div", { class: "worked-result", hidden: true }, h("p", {}, h("b", {}, "Result. "), ...inline(b.result)), h("p", {}, h("b", {}, "What it means. "), ...inline(b.interpretation)));
  const next = h("button", { class: "btn primary", onclick: () => step() }, "Show the first step");
  const step = (silent = false) => {
    if (shown < b.steps.length) {
      const st = b.steps[shown++];
      list.append(h("li", { class: "wstep" }, ...rich(st.text), st.expr != null ? h("p", { class: "calc" }, h("code", {}, `${st.name ? `${st.name} = ` : ""}${st.expr}`), " = ", h("b", {}, String(st.value))) : null));
      next.textContent = shown < b.steps.length ? "Next step" : "Show the result";
    } else {
      result.hidden = false;
      next.remove();
      if (!silent) onDone({ seen: true });
    }
  };
  const inputs = Object.entries(b.inputs ?? {});
  const box = h("section", { class: "block worked" },
    h("p", { class: "q-label" }, "Worked example", b.dataset && b.dataset !== "illustrative" ? h("span", { class: "tag" }, `data: ${b.dataset}`) : h("span", { class: "tag" }, "illustrative")),
    b.title ? h("h3", { class: "block-title" }, inline(b.title)) : null,
    inputs.length ? h("p", { class: "inputs" }, inputs.map(([k, v], i) => [i ? " · " : "", h("code", {}, k), ` = ${v}`])) : null,
    list, result, next);
  if (prior?.seen) { while (shown < b.steps.length) step(true); step(true); }
  return box;
}

/** A faded example: some steps supplied, the rest typed by you, with hints (a hint means it wasn't independent). */
export function fadedExample(b, { prior = null, onResult = () => {}, followUpPrior = null, onFollowUp = () => {} } = {}) {
  let hinted = !!prior?.hinted, hintN = 0;
  const box = h("section", { class: "block faded" });
  const supplied = (b.suppliedSteps ?? []).map((st) => h("li", { class: "wstep" }, ...rich(st.text), st.expr != null ? h("p", { class: "calc" }, h("code", {}, `${st.name ? `${st.name} = ` : ""}${st.expr}`), " = ", h("b", {}, String(st.value))) : null));
  const fields = b.missingSteps.map((ms, i) => {
    const id = `fm-${i}-${Math.random().toString(36).slice(2, 7)}`;
    const input = h("input", { id, class: "field num", inputmode: "decimal", autocomplete: "off", enterkeyhint: "done", placeholder: "Your number" });
    if (prior?.values) input.value = prior.values[i] ?? "";
    return { ms, input, row: h("li", { class: "wstep missing" }, h("label", { for: id }, ...inline(ms.prompt)), h("div", { class: "row" }, input, ms.unit ? h("span", { class: "unit" }, ms.unit) : null)) };
  });
  const hints = h("div", { class: "hints" });
  const hintBtn = h("button", { class: "link", onclick: () => {
    hinted = true;
    if (hintN < b.hints.length) hints.append(h("p", { class: "hint" }, h("b", {}, "Hint. "), ...inline(b.hints[hintN++])));
    if (hintN >= b.hints.length) hintBtn.remove();
  } }, "Show a hint");
  const out = h("div", { class: "explain", "aria-live": "polite" });
  const follow = h("div", {});
  const finish = (values, silent) => {
    const ok = fields.every((f, i) => answerMatches(values[i], f.ms));
    fields.forEach((f, i) => { f.input.readOnly = true; f.input.classList.add(answerMatches(values[i], f.ms) ? "right" : "wrong"); });
    check.remove(); hintBtn.remove();
    out.replaceChildren(h("p", { class: ok ? "verdict good" : "verdict bad" }, ok ? (hinted ? "Right, with a hint." : "Right.") : "Not quite."),
      ...fields.map((f) => h("p", {}, ...inline(f.ms.prompt), ": ", h("b", {}, String(f.ms.answer)), f.ms.unit ? ` ${f.ms.unit}` : "", h("span", { class: "note" }, " · ", h("code", {}, f.ms.expr)))),
      h("p", {}, ...inline(b.solution)));
    if (b.followUp) follow.replaceChildren(choice(b.followUp, { key: `${b.prompt}:follow`, label: "And then", prior: followUpPrior, onAnswer: onFollowUp }));
    if (!silent) { announce(ok ? "Right." : "Not quite."); onResult({ ok, hinted, values }); }
  };
  const check = h("button", { class: "btn primary", onclick: () => {
    const values = fields.map((f) => f.input.value.trim());
    if (values.some((v) => !v)) { out.replaceChildren(h("p", { class: "note" }, "Type a number in each box first (an estimate is fine).")); return; }
    finish(values, false);
  } }, "Check my answer");
  const inputs = Object.entries(b.inputs ?? {});
  box.append(h("p", { class: "q-label" }, "Your turn"), h("p", { class: "qtext" }, ...inline(b.prompt)),
    inputs.length ? h("p", { class: "inputs" }, inputs.map(([k, v], i) => [i ? " · " : "", h("code", {}, k), ` = ${v}`])) : null,
    h("ol", { class: "steps-list" }, ...supplied, ...fields.map((f) => f.row)), hints, h("div", { class: "actions tight" }, check, b.hints?.length ? hintBtn : null), out, follow);
  if (prior?.values) finish(prior.values, true);
  return box;
}

/** A code drawer: only code that ran on a server against a small fixture is shown, with its real output. */
export function codeBlock(b) {
  if (!b.verified?.ok) return null;
  return h("details", { class: "fold code-drawer" }, h("summary", {}, "Code", h("span", { class: "hint" }, `Python · ran on ${b.verified.fixture} data`)),
    h("pre", { class: "code" }, h("code", {}, b.source)),
    b.explain?.length ? h("ul", { class: "code-notes" }, b.explain.map((x) => h("li", {}, ...inline(x)))) : null,
    b.expectedOutput ? [h("p", { class: "q-label" }, "Output"), h("pre", { class: "code out" }, h("code", {}, b.expectedOutput))] : null,
    h("p", { class: "note" }, h("b", {}, "Assumes: "), ...inline(b.assumptions), ` Ran ${b.verified.at.slice(0, 10)} with Python ${b.verified.versions?.python ?? ""}.`));
}

/** Any lesson block, non-interactively where possible (the lesson page and reference topics use this). */
export function block(b, i, { key, glossary, answers = {}, onAnswer = () => {} }) {
  const k = `${key}:${i}`;
  switch (b.type) {
    case "explanation": return explanation(b, glossary);
    case "diagram": return diagram(b);
    case "check": return choice(b, { key: k, prior: answers[k], onAnswer: (a) => onAnswer(k, a, b) });
    case "workedExample": return workedExample(b, { prior: answers[k], onDone: (a) => onAnswer(k, a, b) });
    case "fadedExample": return fadedExample(b, { prior: answers[k], onResult: (a) => onAnswer(k, a, b) });
    case "code": return codeBlock(b);
    default: return null;
  }
}

/** A transfer case: a new scenario, then the task. */
export function transfer(t, { key, prior, onAnswer }) {
  return h("section", { class: "block transfer" }, h("p", { class: "q-label" }, "A new case"), ...rich(t.scenario),
    t.choices ? choice({ ...t, prompt: t.task }, { key: `${key}:transfer`, label: "Decide", prior, onAnswer, after: t.rubric?.length ? h("ul", { class: "rubric" }, t.rubric.map((r) => h("li", {}, inline(r)))) : null })
      : openQuestion({ prompt: t.task, answer: t.answer, rubric: t.rubric }, { key: `${key}:transfer`, label: "Decide", prior, onRate: onAnswer }));
}

/** Apply it to your work: questions to ask of your own data, and a research check you can save. */
export function applyToWork(a, { saved, onSave }) {
  const save = h("button", { class: "btn primary", "aria-pressed": String(!!saved), onclick: () => { onSave(a.suggestedCheck); save.setAttribute("aria-pressed", "true"); save.replaceChildren(icon("check"), "Saved to your notebook"); } },
    saved ? [icon("check"), "Saved to your notebook"] : "Save as a research check");
  return h("section", { class: "block apply" }, h("p", { class: "q-label" }, "Apply it to your work"), h("p", { class: "qtext" }, ...inline(a.prompt)),
    h("ul", { class: "ask-list" }, a.options.map((o) => h("li", {}, h("label", { class: "tick" }, h("input", { type: "checkbox" }), h("span", {}, ...inline(o)))))),
    h("div", { class: "research-check" }, h("p", {}, h("b", {}, "A check to run: "), ...inline(a.suggestedCheck)), save),
    h("details", { class: "fold" }, h("summary", {}, "What you'd expect to see"), h("p", {}, ...inline(a.expectedObservation)), a.caveats?.length ? h("ul", {}, a.caveats.map((c) => h("li", {}, ...inline(c)))) : null),
    h("p", { class: "note private" }, "Nothing leaves this device. No data upload needed."));
}

/** Explain it back: write (or think), then compare with a reference answer and tick the essential points. */
export function teachBack(tb, { prior, onSave }) {
  const ta = h("textarea", { class: "field", rows: "5", placeholder: "Explain it in your own words (optional, stays on this device)", "aria-label": "Your explanation" });
  ta.value = prior?.text ?? "";
  const out = h("div", { class: "explain" });
  const ticks = new Set(prior?.points ?? []);
  const compare = (silent) => {
    btn.remove();
    out.replaceChildren(h("p", { class: "verdict" }, "A reference answer"), ...rich(tb.referenceAnswer),
      h("p", { class: "q-label" }, "Did you cover these?"),
      h("ul", { class: "ask-list" }, tb.essentialPoints.map((p, i) => h("li", {}, h("label", { class: "tick" },
        h("input", { type: "checkbox", checked: ticks.has(i), onchange: (e) => { if (e.target.checked) ticks.add(i); else ticks.delete(i); onSave({ text: ta.value.trim(), points: [...ticks], compared: true }); } }), h("span", {}, ...inline(p)))))));
    if (!silent) onSave({ text: ta.value.trim(), points: [...ticks], compared: true });
  };
  const btn = h("button", { class: "btn primary", onclick: () => compare(false) }, "Compare with a reference answer");
  const box = h("section", { class: "block teachback" }, h("p", { class: "q-label" }, "Explain it back"), h("p", { class: "qtext" }, ...inline(tb.prompt)), ta, btn, out);
  if (prior?.compared) compare(true);
  return box;
}

/** A glossary list. */
export const glossaryList = (list) => h("dl", { class: "glossary" }, list.map((g) => [h("dt", {}, g.term), h("dd", {}, ...inline(g.definition))]));

/** Sources: title, what each supports, a link. */
export const sourceList = (list) => h("ul", { class: "sources" }, list.map((s) => h("li", {},
  h("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title, icon("out")), s.locator ? h("span", { class: "note" }, ` · ${s.locator}`) : null)));
