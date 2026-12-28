// The writer bake-off (hidden page, #/bakeoff): the same lesson written by each candidate writer from
// the same brief and prompt (scripts/lessons.mjs --bakeoff), so you can read them side by side on a
// phone and pick the writer. Read only: answers aren't saved and ideas don't go to the Notebook.
import { h, kids, masthead, loading, getJSON } from "./dom.js";
import { inline } from "./blocks.js";
import { chapterBody, goDeeper } from "./chapter.js";
import { mathText as m } from "./math.js";

const writerName = (w) => (w ?? "unknown").replace(/^opencode\//, "").replace(/^free:/, "");

export async function showBakeoff(ctx, arg) {
  const { view, sync } = ctx;
  const wait = loading();
  view.replaceChildren(masthead("Writer bake-off", "", sync.getStatus(), { href: "#/learn" }), wait);
  let index;
  try { index = await getJSON("data/lessons/bakeoff/index.json"); } catch {
    if (ctx.alive()) wait.replaceWith(h("p", { class: "empty" }, "No bake-off yet."));
    return;
  }
  const entries = index.entries ?? [];
  const chapters = await Promise.all(entries.map((e) => getJSON(`data/lessons/bakeoff/${e.file}`).catch(() => null)));
  if (!ctx.alive()) return;
  if (!entries.length) { wait.replaceWith(h("p", { class: "empty" }, "No bake-off yet.")); return; }
  let pick = Math.min(Math.max(0, Number(arg) || 0), entries.length - 1);
  const seg = h("div", { class: "segmented wide", role: "group", "aria-label": "Writer" });
  const stats = h("dl", { class: "status-list" });
  const body = h("div", {});
  const draw = () => {
    seg.replaceChildren(...entries.map((e, i) => h("button", { class: "seg", "aria-pressed": String(i === pick), onclick: () => {
      pick = i; history.replaceState(null, "", `#/bakeoff/${i}`); draw(); seg.scrollIntoView({ block: "start" });
    } }, writerName(e.writer))));
    const e = entries[pick], C = chapters[pick];
    stats.replaceChildren(...kids(
      h("dt", {}, "Writer"), h("dd", {}, e.writer ?? "unknown"),
      h("dt", {}, "Length"), h("dd", {}, `${e.words.toLocaleString()} words of narrative · ${e.minutes} min`),
      h("dt", {}, "Review"), h("dd", {}, `${e.review.model ?? "none"}: ${e.held ? `held (${e.held})` : e.review.verdict === "publish" ? "publish as written" : "revised after review"}`),
      e.review.summary ? [h("dt", {}, "Reviewer's view"), h("dd", {}, e.review.summary)] : null,
      h("dt", {}, "Cost"), h("dd", {}, e.cost == null ? "unknown" : `$${e.cost.toFixed(3)} (Gemini calls for this version, failed attempts included; OpenCode Go calls count $0)`)));
    if (!C) { body.replaceChildren(h("p", { class: "empty" }, "Couldn't load this version.")); return; }
    const answers = {};
    const parts = chapterBody(C, { answers, onAnswer: (k, a) => { answers[k] = a; }, isCaptured: () => false, onCapture: () => {} });
    body.replaceChildren(
      h("h2", { class: "section-title" }, m(C.title)),
      h("p", { class: "tldr question" }, m(C.question)),
      h("article", { class: "lesson-body chapter" },
        h("p", { class: "lede hook" }, inline(C.hook)),
        parts.sections, parts.models, parts.ideas, parts.recap, parts.quiz),
      goDeeper(C));
  };
  draw();
  wait.replaceWith(h("p", { class: "note" }, "The same lesson, brief and prompt, written by each writer and reviewed by Gemini (the model is named below). Read them and choose the writer."), seg, stats, body);
}
