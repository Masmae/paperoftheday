// Watching: papers matching your rules (authors, journals + title keywords, keywords),
// collected by the daily run into data/watch.json. Rules are edited here and saved to data/me.json.
import { h, store, getJSON, fmtShort, masthead, kids, goBack, loading, isSaved, toggleSaved, announce, saveLabel, icon } from "./dom.js";
import { viridis } from "./look.js";
import { writeControl, loadGenerated } from "./ondemand.js";

/** Same rule as scripts/ondemand.mjs: the file holding a paper's on-demand summary. */
const summaryPath = (key) => `data/summaries/${key.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 120)}.json`;

let filter = "all";

export async function showWatching(ctx, arg) {
  const { view, sync } = ctx;
  if (arg === "edit") return editRules(ctx);
  const wait = loading();
  view.replaceChildren(masthead("Watching", "", sync.getStatus()), wait);
  let feed, failed = false;
  try { feed = await getJSON("data/watch.json"); } catch { feed = { items: [], rules: [] }; failed = true; }
  if (!ctx.alive()) return;          // you went to another page while this loaded
  wait.remove();
  if (failed) { view.append(h("p", { class: "empty" }, "Couldn't load Watching. Check your connection.")); return; }
  const lastSeen = store.get("watchSeen", "");
  store.set("watchSeen", feed.updated ?? "");
  const isNew = (it) => lastSeen && (it.firstSeen ?? "") > lastSeen;

  const counts = {};
  for (const it of feed.items) for (const r of it.rules) counts[r] = (counts[r] ?? 0) + 1;
  const labels = (feed.rules ?? []).map((r) => r.label).filter((l) => counts[l]);
  if (filter !== "all" && !counts[filter]) filter = "all";

  // Each rule gets a colour, like a series in a plot's legend.
  const all = (feed.rules ?? []).map((r) => r.label);
  const colour = (label) => viridis(all.length > 1 ? Math.max(0, all.indexOf(label)) / (all.length - 1) * 0.85 : 0.4);
  const list = h("div", {});
  const draw = () => {
    const items = feed.items.filter((it) => filter === "all" || it.rules.includes(filter));
    list.replaceChildren(...(items.length ? items.map((it) => item(it, isNew(it), sync, colour))
      : [h("p", { class: "empty" }, feed.items.length ? "Nothing for this rule yet." : "No matches yet. They arrive with the next daily run.")]));
  };
  const chips = h("div", { class: "chips filter" });
  const drawChips = () => chips.replaceChildren(
    ...[["all", `All ${feed.items.length}`], ...labels.map((l) => [l, `${l} ${counts[l]}`])].map(([key, text]) =>
      h("button", { class: "chip" + (filter === key ? " on" : ""), onclick: () => { filter = key; drawChips(); draw(); } }, key === "all" ? null : key_(colour(key)), text)));
  drawChips(); draw();

  const fresh = feed.items.filter(isNew).length;
  view.append(...kids(
    h("p", { class: "note" }, `${fresh ? `${fresh} new since your last visit · ` : ""}Updated ${feed.updated ? fmtShort(feed.updated) : "—"} · last 60 days`),
    h("div", { class: "actions" }, h("a", { class: "btn", href: "#/watching/edit" }, "Edit what to watch")),
    labels.length ? chips : null,
    list));
}

/** A legend key: a small dot in a rule's colour. */
function key_(color) { const k = h("span", { class: "key", "aria-hidden": "true" }); k.style.background = color; return k; }

function item(it, fresh, sync, colour) {
  const aiBox = h("div", { class: "ai-box" });
  let aiLoaded = false;
  const loadAI = async () => {
    if (aiLoaded) return;
    aiLoaded = true;
    const file = await loadGenerated(sync, summaryPath(it.key));
    showAI(file);
  };
  const showAI = (file) => {
    if (file?.status === "ok") return aiBox.replaceChildren(summaryEl(file.summary));
    if (file?.status === "nofulltext") return aiBox.replaceChildren(h("p", { class: "note" }, "No free full text for this paper, so there's no AI summary."));
    aiBox.replaceChildren(...kids(writeControl(sync, {
      kind: "summary", id: it.key, path: summaryPath(it.key), label: "AI summary from the full text",
      done: (f, since) => f && (f.status !== "failed" || (f.at ?? 0) > since),     // an old failure doesn't count
      onReady: showAI,
    }), file?.status === "failed" ? h("p", { class: "note" }, `The last try didn't work${file.error ? ` (${file.error})` : ""}. You can try again.`) : null));
  };
  const save = h("button", { class: "btn", "aria-pressed": String(isSaved(it.url)), onclick: () => {
    const on = toggleSaved({ url: it.url, title: it.title, venue: it.venue, date: it.date ?? it.firstSeen, from: "watching" });
    save.setAttribute("aria-pressed", String(on));
    save.replaceChildren(...saveLabel(on));
    announce(on ? "Saved. It's in Archive, under Saved." : "Removed from Saved.");
  } }, saveLabel(isSaved(it.url)));
  const detail = h("div", { class: "detail", hidden: true },
    aiBox,
    it.authors?.length ? h("div", { class: "authors" }, it.authors.join(", ") + (it.authorCount > it.authors.length ? ` +${it.authorCount - it.authors.length} more` : "")) : null,
    it.abstract ? h("p", { class: "abstract" }, it.abstract) : null,
    h("div", { class: "actions" }, h("a", { class: "btn primary", href: it.url, target: "_blank", rel: "noopener noreferrer" }, "Read the paper", icon("out")), save));
  const head = h("button", { class: "item-head", "aria-expanded": "false", onclick: () => {
    detail.hidden = !detail.hidden; head.setAttribute("aria-expanded", String(!detail.hidden));
    if (!detail.hidden) loadAI();
  } },
    h("div", { class: "t" }, fresh ? h("span", { class: "new" }, "New") : null, it.title),
    h("div", { class: "m" }, [it.venue, it.preprint && it.venue !== "Preprint" ? "preprint" : null, it.date ? fmtShort(it.date) : null].filter(Boolean).join(" · ")),
    h("div", { class: "rules" }, it.rules.map((r) => h("span", { class: "rule" }, key_(colour(r)), r))));
  return h("div", { class: "item watch" }, head, detail);
}

/** The structured summary (same parts as Paper of the Day's). */
function summaryEl(sm) {
  const part = (title, body) => h("div", { class: "panel" }, h("h4", {}, title), body);
  return h("section", { class: "summary panels" },
    h("div", { class: "panel lead" }, h("div", { class: "panel-head" }, h("b", {}, "AI summary"), h("span", { class: "src" }, `from the ${sm.source}`)), h("p", { class: "tldr" }, sm.tldr)),
    part("Background", h("p", {}, sm.background)),
    part("What they did", h("p", {}, sm.approach)),
    part("Key findings", h("ul", {}, (sm.findings ?? []).map((f) => h("li", {}, f)))),
    part("Why it matters", h("p", {}, sm.why)),
    part("Limitations", h("p", {}, sm.limitations)));
}

function editRules(ctx) {
  const { view, sync } = ctx;
  const w = structuredClone(sync.getMe().watch ?? { authors: [], journals: [], keywords: [] });
  const lines = (s) => s.split(/\n|;/).map((x) => x.trim()).filter(Boolean);
  const commas = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);
  const authors = h("textarea", { class: "field", rows: "4", placeholder: "Fabian Theis\nAviv Regev", "aria-labelledby": "w-authors" });
  authors.value = w.authors.join("\n");
  const keywords = h("textarea", { class: "field", rows: "3", placeholder: "perturbation\nvirtual cell", "aria-labelledby": "w-keywords" });
  keywords.value = w.keywords.join("\n");
  const rows = h("div", {});
  const journalRow = (j) => {
    const name = h("input", { class: "field", placeholder: "Journal, e.g. Nature Methods", "aria-label": "Journal" }); name.value = j.name ?? "";
    const kws = h("input", { class: "field", placeholder: "title keywords, comma-separated (empty = all papers)", "aria-label": "Keywords" }); kws.value = (j.keywords ?? []).join(", ");
    const row = h("div", { class: "jrow" }, name, kws, h("button", { class: "link", "aria-label": `Remove ${j.name || "this journal"}`, onclick: () => row.remove() }, "Remove"));
    row.read = () => ({ name: name.value.trim(), keywords: commas(kws.value) });
    return row;
  };
  rows.append(...w.journals.map(journalRow));
  const msg = h("p", { class: "note" });
  view.replaceChildren(...kids(
    masthead("What to watch", "", sync.getStatus(), { href: "#/watching", label: "Watching" }),
    sync.getToken() ? null : h("p", { class: "warn" }, "This device isn't connected to GitHub, so the daily run won't see these changes. Connect it in ", h("a", { href: "#/settings" }, "Settings"), "."),
    h("h2", { class: "section-title" }, "Journals + title keywords"),
    h("p", { class: "note" }, "A paper matches if it's in the journal and its title contains any keyword. Use the journal's full name, like “Nature Biotechnology”."),
    rows,
    h("button", { class: "btn", onclick: () => rows.append(journalRow({})) }, "+ Add journal"),
    h("h2", { class: "section-title", id: "w-authors" }, "Authors and labs"),
    h("p", { class: "note" }, "One per line, full name (“Fabian Theis”). Any journal or preprint."),
    authors,
    h("h2", { class: "section-title", id: "w-keywords" }, "Keywords anywhere"),
    h("p", { class: "note" }, "One per line. Matches titles in any journal or preprint server, so keep these specific."),
    keywords,
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: async () => {
        const next = { authors: lines(authors.value), keywords: lines(keywords.value), journals: [...rows.children].map((r) => r.read()).filter((j) => j.name) };
        msg.textContent = "Saving…";
        await sync.update((m) => { m.watch = next; }, "Update watch rules from the app");
        const st = sync.getStatus();
        msg.textContent = st.state === "error" ? `Not saved to GitHub: ${st.message}`
          : sync.getToken() ? "Saved. New rules are searched in the next daily run (back 60 days)."
            : "Saved on this device only. The daily run won't see these rules until you connect GitHub in Settings.";
      } }, "Save"),
      h("button", { class: "btn", onclick: () => goBack("#/watching") }, "Back")),
    msg));
}
