// Notebook: your running research notebook, in this browser only. Ideas (written here, or captured
// with one tap from a lesson's idea seeds), each with optional fields for what might explain it,
// what could tell the explanations apart, and relevant papers; your notes and highlights on papers
// and lessons; research checks from the December 2026 course. Every entry links to where it came
// from. Search, tags, and a Markdown export.
import { h, kids, masthead, fmtShort, localDay, notesAll, announce, download, toast, icon } from "./dom.js";
import * as P from "./progress.js";

const VIEWS = [["ideas", "Ideas"], ["notes", "Notes & highlights"]];
let mode = "ideas", query = "", tag = null;

export function showNotebook(ctx, arg) {
  const { view, sync } = ctx;
  if (VIEWS.some(([k]) => k === arg)) mode = arg;
  const segs = h("div", { class: "segmented wide", role: "group", "aria-label": "Show" });
  const input = h("input", { id: "nb-q", class: "field search", type: "search", placeholder: "Search your notebook", autocomplete: "off", value: query });
  const tags = h("div", { class: "chips facets", role: "group", "aria-label": "Tags" });
  const list = h("div", { class: "nb-list" });
  const capture = newIdea(() => draw());
  const drawSegs = () => segs.replaceChildren(...VIEWS.map(([k, label]) => h("button", { class: "seg", "aria-pressed": String(mode === k), onclick: () => {
    mode = k; history.replaceState(history.state, "", `#/notebook/${k}`); drawSegs(); draw();
  } }, label)));
  const words = () => query.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (t) => words().every((w) => t.toLowerCase().includes(w));

  function draw() {
    capture.hidden = mode !== "ideas";
    if (mode === "ideas") {
      const all = P.ideas();
      const tagSet = [...new Set(all.flatMap((x) => x.tags ?? []))].sort();
      if (tag && !tagSet.includes(tag)) tag = null;
      tags.replaceChildren(...tagSet.map((t) => h("button", { class: "chip" + (tag === t ? " on" : ""), "aria-pressed": String(tag === t), onclick: () => { tag = tag === t ? null : t; draw(); } }, `#${t}`)));
      const ideas = all.filter((x) => (!tag || x.tags?.includes(tag)) && match([x.text, x.explain, x.distinguish, x.papers, x.from?.title, ...(x.tags ?? [])].join(" ")));
      const nb = P.notebook();
      const checks = nb.checks.filter((c) => match(`${c.text} ${c.title}`));
      const entries = nb.entries.filter((e) => match(`${e.title} ${e.prompt} ${e.text}`));
      if (!ideas.length && !checks.length && !entries.length) {
        list.replaceChildren(h("div", { class: "empty" }, h("p", {}, all.length || query ? `Nothing matches “${query.trim()}”.` : "Write an idea above, or save one from the idea seeds at the end of any lesson. Everything stays on this device."),
          !all.length ? h("a", { class: "btn", href: "#/learn" }, "Go to Learn") : null));
        return;
      }
      list.replaceChildren(...kids(ideas.map((x) => ideaRow(x, draw)),
        checks.length ? [h("h2", { class: "section-title month" }, "Research checks"), checks.map((c) => h("div", { class: "item check-row" + (c.done ? " done" : "") },
          h("label", { class: "tick" }, h("input", { type: "checkbox", checked: !!c.done, onchange: (e) => { P.toggleCheck(c.id, e.target.checked); announce(e.target.checked ? "Marked done." : "Not done."); } }), h("span", { class: "t" }, c.text)),
          h("div", { class: "m" }, h("a", { href: `#/learn/methods/${c.from}` }, c.title), ` · ${fmtShort(c.at)}`),
          h("button", { class: "link remove", "aria-label": `Remove “${c.text}”`, onclick: () => { P.removeCheck(c.id); announce("Removed."); draw(); } }, "Remove")))] : null,
        entries.length ? [h("h2", { class: "section-title month" }, "What you wrote in sessions"), entries.map((e) => h("div", { class: "item entry-row" },
          h("div", { class: "m" }, fmtShort(e.at)), h("div", { class: "t" }, e.title), e.prompt ? h("p", { class: "note" }, e.prompt) : null, e.text ? h("p", { class: "takeaway" }, `“${e.text}”`) : null))] : null));
    } else {
      tags.replaceChildren();
      const notes = Object.entries(notesAll()).filter(([, n]) => match([n.title, n.venue, n.takeaway, ...(n.highlights ?? []).map((x) => x.text)].join(" ")))
        .sort((a, b) => String(b[1].updated ?? "").localeCompare(String(a[1].updated ?? "")));
      if (!notes.length) {
        list.replaceChildren(h("div", { class: "empty" }, h("p", {}, query ? `Nothing matches “${query.trim()}”.` : "Takeaways and highlights you make on papers and lessons collect here."), h("a", { class: "btn", href: "#/" }, "Today's paper")));
        return;
      }
      list.replaceChildren(...notes.map(([href, n]) => h("a", { class: "item note-row", href },
        h("div", { class: "m" }, [n.venue, n.updated ? fmtShort(localDay(n.updated)) : null].filter(Boolean).join(" · ")),
        h("div", { class: "t" }, n.title ?? href),
        n.takeaway ? h("p", { class: "takeaway" }, `“${n.takeaway}”`) : null,
        n.highlights?.length ? h("ul", { class: "highlights mini" }, n.highlights.slice(0, 4).map((x) => h("li", {}, h("q", {}, x.text)))) : null)));
    }
  }

  input.addEventListener("input", () => { query = input.value; draw(); });
  view.replaceChildren(...kids(masthead("Notebook", "", sync.getStatus()), segs, capture,
    h("label", { class: "sr-only", for: "nb-q" }, "Search your notebook"), input, tags, list,
    h("div", { class: "actions nb-tools" }, h("button", { class: "btn", onclick: () => { download(`notebook-${localDay()}.md`, markdown(), "text/markdown"); toast("Notebook exported as Markdown."); } }, "Export as Markdown")),
    h("p", { class: "note private" }, "Your notebook stays in this browser. Back it up in Settings → Data and backup.")));
  drawSegs(); draw();
}

/** A one-line idea capture at the top of Ideas. */
function newIdea(onAdd) {
  const ta = h("textarea", { class: "field", rows: "2", id: "nb-new", placeholder: "An observation, a question, a hypothesis…" });
  const add = h("button", { class: "btn primary", onclick: () => {
    const text = ta.value.trim();
    if (!text) { ta.focus(); return; }
    const tags = [...text.matchAll(/#([\p{L}\d-]+)/gu)].map((x) => x[1].toLowerCase());
    P.addIdea({ text, tags });
    ta.value = "";
    announce("Idea saved.");
    onAdd();
  } }, icon("plus"), "Add idea");
  return h("div", { class: "nb-new" }, h("label", { class: "sr-only", for: "nb-new" }, "New idea"), ta, h("div", { class: "row" }, h("p", { class: "note" }, "Tag with #words."), add));
}

/** One idea: its text, where it came from, and (opened) the fields that turn it into a research question. */
function ideaRow(x, redraw) {
  const fields = [["explain", "What might explain this?"], ["distinguish", "What could distinguish the explanations?"], ["papers", "Relevant papers"]];
  const filled = fields.filter(([k]) => x[k]).length;
  const body = h("div", { class: "idea-edit", hidden: true });
  const open = () => {
    const text = h("textarea", { class: "field", rows: "3", "aria-label": "Idea" }); text.value = x.text;
    const inputs = fields.map(([k, label]) => { const t = h("textarea", { class: "field", rows: "2", "aria-label": label, placeholder: label }); t.value = x[k] ?? ""; return [k, label, t]; });
    const tagIn = h("input", { class: "field", "aria-label": "Tags", placeholder: "tags, comma-separated", value: (x.tags ?? []).join(", ") });
    body.replaceChildren(text, ...inputs.flatMap(([, label, t]) => [h("p", { class: "label" }, label), t]), h("p", { class: "label" }, "Tags"), tagIn,
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => {
          P.updateIdea(x.id, { text: text.value.trim() || x.text, ...Object.fromEntries(inputs.map(([k, , t]) => [k, t.value.trim()])), tags: tagIn.value.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean) });
          announce("Saved."); redraw();
        } }, "Save"),
        h("button", { class: "btn", onclick: () => { body.hidden = true; toggle.setAttribute("aria-expanded", "false"); } }, "Cancel"),
        h("button", { class: "link remove", onclick: () => { if (confirm("Delete this idea?")) { P.removeIdea(x.id); announce("Deleted."); redraw(); } } }, "Delete")));
    body.hidden = false;
    text.focus();
  };
  const toggle = h("button", { class: "idea-text", "aria-expanded": "false", onclick: () => { if (body.hidden) { toggle.setAttribute("aria-expanded", "true"); open(); } else { body.hidden = true; toggle.setAttribute("aria-expanded", "false"); } } }, x.text);
  return h("article", { class: "item idea-row" }, toggle,
    h("div", { class: "m" }, [fmtShort(x.at), filled ? `${filled} of 3 questions answered` : null].filter(Boolean).join(" · "),
      x.from ? [" · ", h("a", { href: x.from.href }, x.from.title)] : null,
      (x.tags ?? []).map((t) => h("span", { class: "tag" }, `#${t}`))),
    body);
}

/** The whole notebook as Markdown, with links back to the app. */
function markdown() {
  const base = `${location.origin}${location.pathname}`;
  const lines = ["# Research notebook", "", `Exported ${localDay()}.`, "", "## Ideas", ""];
  for (const x of P.ideas()) {
    lines.push(`- ${x.text}${x.tags?.length ? ` ${x.tags.map((t) => `#${t}`).join(" ")}` : ""}`);
    for (const [k, label] of [["explain", "What might explain this"], ["distinguish", "What could distinguish the explanations"], ["papers", "Relevant papers"]]) if (x[k]) lines.push(`  - ${label}: ${x[k]}`);
    lines.push(`  - ${x.from ? `From [${x.from.title}](${base}${x.from.href}), ` : ""}${x.at}`);
  }
  lines.push("", "## Notes and highlights", "");
  for (const [href, n] of Object.entries(notesAll())) {
    lines.push(`### [${n.title ?? href}](${base}${href})`, "");
    if (n.takeaway) lines.push(`Takeaway: ${n.takeaway}`, "");
    for (const x of n.highlights ?? []) lines.push(`> ${x.text}`, "");
  }
  const nb = P.notebook();
  if (nb.checks.length) { lines.push("## Research checks", ""); for (const c of nb.checks) lines.push(`- [${c.done ? "x" : " "}] ${c.text} (${c.title})`); }
  return lines.join("\n") + "\n";
}
