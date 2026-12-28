// A lesson of the syllabus, drawn as a short chapter (Stain world, see DESIGN.md): the hook, the
// narrative in sections (text with math, diagrams, the landmark experiment, questions inside the text),
// what it means for models, open problems and idea seeds (each one tap from the Notebook), the recap
// and quiz, and where to go deeper. Nothing here stores anything: answers and captures go through
// the callbacks.
import { h, icon, announce } from "./dom.js";
import { inline, rich, choice, diagram, glossaryList } from "./blocks.js";
import { mathText as m } from "./math.js";

const ROLE = { landmark: "Landmark papers", review: "Reviews", frontier: "Current research", textbook: "Textbooks", resource: "Resources" };
const ROLE_ORDER = ["landmark", "review", "frontier", "textbook", "resource"];

/** The landmark experiment or paper: the question, what was done, what was seen, and why it settles (or doesn't settle) the question. */
function experiment(b, sources) {
  const s = sources.find((x) => x.id === b.source);
  return h("figure", { class: "experiment" },
    h("figcaption", {}, h("span", { class: "exp-k" }, "The experiment"), h("b", { class: "exp-t" }, inline(b.title))),
    h("dl", { "data-hl": "" },
      h("dt", {}, "Question"), h("dd", {}, inline(b.question)),
      h("dt", {}, "What they did"), h("dd", {}, inline(b.design)),
      h("dt", {}, "What they saw"), h("dd", {}, inline(b.result)),
      h("dt", {}, "Why it matters"), h("dd", {}, inline(b.logic))),
    s ? h("a", { class: "exp-src", href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title, icon("out")) : null);
}

/** A sketch of code: shown as reading material, labelled as not run. */
const code = (b) => h("details", { class: "fold code-drawer" }, h("summary", {}, "Code", h("span", { class: "hint" }, "a sketch, not run")),
  h("pre", { class: "code" }, h("code", {}, b.source)),
  b.explain?.length ? h("ul", { class: "code-notes" }, b.explain.map((x) => h("li", {}, inline(x)))) : null,
  h("p", { class: "note" }, inline(b.note)));

/** One block of a section. `k` keys its saved answer. */
function sectionBlock(b, k, o) {
  switch (b.type) {
    case "text": return rich(b.text);
    case "diagram": return diagram(b);
    case "check": return choice(b, { key: k, label: b.kind === "predict" ? "Predict" : "Think it through", prior: o.answers[k], onAnswer: (a) => o.onAnswer(k, a, b) });
    case "experiment": return experiment(b, o.sources);
    case "code": return code(b);
    default: return null;
  }
}

/** A capture button: saves `text` as an idea in the Notebook, once. */
export function captureButton(text, { saved, onCapture, label = "Save to Notebook" }) {
  const btn = h("button", { class: "btn capture", "aria-pressed": String(!!saved), onclick: () => {
    if (btn.getAttribute("aria-pressed") === "true") return;
    onCapture(text);
    btn.setAttribute("aria-pressed", "true");
    btn.replaceChildren(icon("check"), "In your Notebook");
    announce("Saved to your Notebook.");
  } }, saved ? [icon("check"), "In your Notebook"] : [icon("plus"), label]);
  return btn;
}

/**
 * The chapter's body. `o`: { answers (saved choices by key), onAnswer(key, answer, block),
 * isCaptured(text), onCapture(text, idea), glossary (term lookup, unused for now) }.
 */
export function chapterBody(C, o) {
  const sections = C.sections.map((s, i) => h("section", { class: "chap-sec", "aria-labelledby": `sec-${i}` },
    h("h3", { class: "sec-h", id: `sec-${i}` }, m(s.heading)),
    s.blocks.map((b, j) => sectionBlock(b, `${C.id}:s${i}:${j}`, { ...o, sources: C.sources }))));

  const md = C.models;
  const models = h("section", { class: "chap-models", "aria-labelledby": "models-h" },
    h("h3", { class: "sec-h", id: "models-h" }, C.track === "ml" ? "Using this in a biological model" : "What this means for models"),
    h("p", { class: "models-k" }, C.track === "ml" ? "Where it shows up in biological data" : "How the data come to be"), ...rich(md.process),
    h("p", { class: "models-k" }, "What a model should assume"),
    h("ul", { class: "biases", "data-hl": "" }, md.biases.map((x) => h("li", {}, h("b", {}, inline(x.name)), " ", inline(x.why)))),
    h("p", { class: "models-k" }, "How current tools handle it"),
    h("div", { class: "tools" }, md.tools.map((t) => h("div", { class: "tool" }, h("p", { class: "tool-n" }, inline(t.name)),
      h("p", { "data-hl": "" }, inline(t.how)), h("p", { class: "breaks", "data-hl": "" }, h("b", {}, "Where it breaks. "), inline(t.breaks))))),
    h("p", { class: "models-k" }, C.track === "ml" ? "Designing with it" : "If you build one"), ...rich(md.design));

  const ideas = h("section", { class: "chap-ideas", "aria-labelledby": "ideas-h" },
    h("h3", { class: "sec-h", id: "ideas-h" }, "Open problems and idea seeds"),
    C.ideas.map((x) => h("article", { class: "idea" },
      h("h4", {}, inline(x.title)), h("p", { "data-hl": "" }, inline(x.idea)),
      h("p", { class: "idea-test", "data-hl": "" }, h("b", {}, "What would show it works. "), inline(x.test)),
      x.risk ? h("p", { class: "note" }, h("b", {}, "Why it might not. "), inline(x.risk)) : null,
      captureButton(`${x.title}: ${x.idea}`, { saved: o.isCaptured(`${x.title}: ${x.idea}`), onCapture: (t) => o.onCapture(t, x) }))));

  const recap = h("section", { class: "chap-recap", "aria-labelledby": "recap-h" },
    h("h3", { class: "sec-h", id: "recap-h" }, "Recap"),
    h("ul", { class: "recap", "data-hl": "" }, C.recap.map((r) => h("li", {}, inline(r)))));

  const quiz = h("section", { class: "chap-quiz", "aria-labelledby": "quiz-h" },
    h("h3", { class: "sec-h", id: "quiz-h" }, "Quiz"),
    h("p", { class: "note" }, "Not graded. Wrong answers come back in review with a different question."),
    C.quiz.map((q, i) => choice(q, { key: `${C.id}:q${i}`, label: `Question ${i + 1}${q.kind === "transfer" ? " · a new case" : ""}`, prior: o.answers[`${C.id}:q${i}`], onAnswer: (a) => o.onAnswer(`${C.id}:q${i}`, a, q) })));

  return { sections, models, ideas, recap, quiz };
}

/** "Go deeper": the lesson's sources by kind, each with what it supports; then extra reading links. */
export function goDeeper(C, extra = []) {
  const groups = ROLE_ORDER.map((r) => [r, C.sources.filter((s) => s.role === r)]).filter(([, list]) => list.length);
  return h("section", { class: "chap-deeper", "aria-labelledby": "deeper-h" },
    h("h3", { class: "sec-h", id: "deeper-h" }, "Go deeper"),
    groups.map(([r, list]) => [h("p", { class: "models-k" }, ROLE[r]),
      h("ul", { class: "sources" }, list.map((s) => h("li", {}, h("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title, icon("out")), s.locator ? h("span", { class: "note" }, ` · ${s.locator}`) : null)))]),
    extra,
    C.glossary?.length ? h("details", { class: "fold" }, h("summary", {}, "Terms", h("span", { class: "hint" }, `${C.glossary.length}`)), glossaryList(C.glossary)) : null);
}
