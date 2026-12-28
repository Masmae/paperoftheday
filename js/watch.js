// Watching (in Library): papers matching your rules (authors, journals + title keywords, keywords),
// collected by the daily run into data/watch.json. An inbox: New (not seen or dismissed yet) and All, each
// paper opening in the same reader as the daily papers. Seen and dismissed are kept in this browser;
// rules are edited here and saved to data/me.json.
import { h, store, getJSON, fmtShort, masthead, kids, goBack, loading, isSaved, toggleSaved, announce, icon, authorLine, toast } from "./dom.js";
import { viridis } from "./look.js";
import { writeControl, loadGenerated } from "./ondemand.js";
import { readerView } from "./reader.js";

/** Same rule as scripts/ondemand.mjs: the file holding a paper's on-demand summary. */
const summaryPath = (key) => `data/summaries/${key.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 120)}.json`;
const paperHref = (key) => `#/watching/paper/${encodeURIComponent(key)}`;

let filter = "all", mode = "new";
let feedLoad = null;
const loadFeed = () => (feedLoad ??= getJSON("data/watch.json").catch((e) => { feedLoad = null; throw e; }));

/**
 * Each paper's place in the inbox: { key → "seen" | "dismissed" }. The first time, papers older
 * than your last visit with the old version (or a week) count as seen, so New starts small.
 */
function inbox(feed) {
  let st = store.get("watchState", null);
  if (!st) {
    const before = store.get("watchSeen", "") || new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    st = Object.fromEntries(feed.items.filter((it) => (it.firstSeen ?? "") <= before).map((it) => [it.key, "seen"]));
    store.set("watchState", st);
  }
  return st;
}
function setInbox(key, value) {
  const st = store.get("watchState", {});
  if (value) st[key] = value; else delete st[key];
  store.set("watchState", st);
}

/** Why a paper matched, in words: "Nature · title has “spatial”", "author Fabian Theis", "title has “perturbation”". */
function reasons(it, rules) {
  const title = it.title.toLowerCase();
  return it.rules.map((label) => {
    const j = rules?.journals?.find((x) => x.name === label);
    if (j) { const k = (j.keywords ?? []).find((w) => title.includes(w.toLowerCase())); return k ? `${label} · title has “${k}”` : label; }
    if (rules?.authors?.includes(label)) return `author ${label}`;
    if (/^“.*”$/.test(label)) return `title has ${label}`;
    return label;
  });
}

/** The Watching inbox (shown in Library under Watching, below `header`), a Watching paper, or the rules. */
export async function showWatching(ctx, arg, sub, header = null) {
  const { view, sync } = ctx;
  if (arg === "edit") return editRules(ctx);
  if (arg === "paper" && sub) return paperPage(ctx, decodeURIComponent(sub));
  const wait = loading();
  view.replaceChildren(...(header ?? [masthead("Watching", "", sync.getStatus())]), wait);
  let feed;
  try { feed = await loadFeed(); } catch {
    if (ctx.alive()) wait.replaceWith(h("p", { class: "empty" }, "Couldn't load Watching. Check your connection."));
    return;
  }
  await ctx.meReady.catch(() => {});
  if (!ctx.alive()) return;
  wait.remove();
  const rules = sync.getMe().watch;
  const st = inbox(feed);
  const isNew = (it) => !st[it.key];

  const counts = {};
  for (const it of feed.items) for (const r of it.rules) counts[r] = (counts[r] ?? 0) + 1;
  const labels = (feed.rules ?? []).map((r) => r.label).filter((l) => counts[l]);
  if (filter !== "all" && !counts[filter]) filter = "all";

  // Each rule gets a colour, like a series in a plot's legend.
  const all = (feed.rules ?? []).map((r) => r.label);
  const colour = (label) => viridis(all.length > 1 ? Math.max(0, all.indexOf(label)) / (all.length - 1) * 0.85 : 0.4);
  const list = h("div", {});
  const segs = h("div", { class: "segmented", role: "group", "aria-label": "Watching" });
  const visible = () => feed.items.filter((it) => (filter === "all" || it.rules.includes(filter)) && (mode === "all" || isNew(it)));
  const drawSegs = () => {
    const fresh = feed.items.filter(isNew).length;
    segs.replaceChildren(...[["new", `New ${fresh || ""}`.trim()], ["all", `All ${feed.items.length}`]].map(([k, label]) =>
      h("button", { class: "seg", "aria-pressed": String(mode === k), onclick: () => { mode = k; drawSegs(); draw(); } }, label)));
  };
  const draw = () => {
    const items = visible();
    if (!items.length) {
      list.replaceChildren(h("div", { class: "empty" }, h("p", {}, mode === "new" ? "You're up to date. Nothing new since you last looked."
        : feed.items.length ? "Nothing for this rule yet." : "No matches yet. They arrive with the next daily run."),
        mode === "new" && feed.items.length ? h("button", { class: "btn", onclick: () => { mode = "all"; drawSegs(); draw(); } }, `See all ${feed.items.length}`) : null));
      return;
    }
    list.replaceChildren(...items.map((it) => row(it)));
  };
  /** One paper: tap to read it; Save and Dismiss (or Seen) right on the row. */
  const row = (it) => {
    const save = h("button", { class: "icon-btn", "aria-pressed": String(isSaved(it.url)), "aria-label": `Save “${it.title}”`, onclick: () => {
      const on = toggleSaved(saveEntry(it));
      save.setAttribute("aria-pressed", String(on));
      save.replaceChildren(icon(on ? "starOn" : "star"));
      announce(on ? "Saved. It's in Library, under Saved." : "Removed from Saved.");
    } }, icon(isSaved(it.url) ? "starOn" : "star"));
    const state = st[it.key];
    const dismiss = h("button", { class: "icon-btn", "aria-label": state === "dismissed" ? `Bring back “${it.title}”` : `Dismiss “${it.title}”`, onclick: () => {
      const back = st[it.key] === "dismissed";
      st[it.key] = back ? undefined : "dismissed";
      setInbox(it.key, back ? null : "dismissed");
      drawSegs(); draw();
      if (!back) toast("Dismissed. It's still under All.");
    } }, icon(state === "dismissed" ? "back" : "cross"));
    const why = reasons(it, rules);
    return h("div", { class: "item watch" + (state === "dismissed" ? " dismissed" : "") },
      h("a", { class: "watch-link", href: paperHref(it.key) },
        h("div", { class: "t" }, isNew(it) ? h("span", { class: "new" }, "New") : null, it.title),
        h("div", { class: "m" }, [it.venue, it.preprint && it.venue !== "Preprint" ? "preprint" : null, it.date ? fmtShort(it.date) : null, state === "dismissed" ? "dismissed" : null].filter(Boolean).join(" · ")),
        h("div", { class: "rules" }, it.rules.map((r, i) => h("span", { class: "rule" }, key_(colour(r)), why[i])))),
      h("div", { class: "row-actions" }, save, dismiss));
  };
  const chips = h("div", { class: "chips filter" });
  const drawChips = () => chips.replaceChildren(
    ...[["all", "Every rule"], ...labels.map((l) => [l, `${l} ${counts[l]}`])].map(([key, text]) =>
      h("button", { class: "chip" + (filter === key ? " on" : ""), "aria-pressed": String(filter === key), onclick: () => { filter = key; drawChips(); draw(); } }, key === "all" ? null : key_(colour(key)), text)));
  drawSegs(); drawChips(); draw();
  const markAll = h("button", { class: "link", onclick: () => {
    for (const it of visible()) if (isNew(it)) { st[it.key] = "seen"; setInbox(it.key, "seen"); }
    drawSegs(); draw(); announce("Marked as seen.");
  } }, "Mark these seen");

  view.append(...kids(
    segs,
    h("p", { class: "note" }, `Updated ${feed.updated ? fmtShort(feed.updated) : "—"} · matches from the last 60 days`),
    labels.length ? chips : null,
    h("div", { class: "actions inbox-actions" }, h("a", { class: "btn", href: "#/watching/edit" }, "Edit what to watch"), mode === "new" ? markAll : null),
    list));
}

/** What Save keeps for a Watching paper: enough to open and cite it after it leaves the feed. */
const saveEntry = (it) => ({ url: it.url, title: it.title, venue: it.venue, date: it.date ?? it.firstSeen, from: "watching", href: paperHref(it.key),
  key: it.key, authors: it.authors, authorCount: it.authorCount, doi: it.doi ?? (/^10\./.test(it.key) ? it.key : undefined), preprint: it.preprint, abstract: it.abstract });

/** A Watching paper in the shared reader, with its on-demand AI summary when there is one. */
async function paperPage(ctx, key) {
  const { view, sync } = ctx;
  const head = masthead("Watching", "", sync.getStatus(), { href: "#/library/watching" });
  const wait = loading();
  view.replaceChildren(head, wait);
  let feed = null;
  try { feed = await loadFeed(); } catch { /* offline: a saved copy may do */ }
  await ctx.meReady.catch(() => {});
  if (!ctx.alive()) return;
  const it = feed?.items.find((x) => x.key === key) ?? store.get("saved", []).find((s) => s.key === key || s.href === paperHref(key));
  if (!it) { wait.replaceWith(h("p", { class: "empty" }, "This paper isn't in Watching any more (matches stay 60 days).")); return; }
  setInbox(key, "seen");
  const file = await loadGenerated(sync, summaryPath(key));
  if (!ctx.alive()) return;
  const p = { ...it, authors: it.authors ?? [], authorCount: it.authorCount ?? it.authors?.length ?? 0, doi: it.doi ?? (/^10\./.test(key) ? key : null),
    summary: file?.status === "ok" ? file.summary : null, ...(file?.figure ? { figure: file.figure } : {}) };
  const control = () => h("div", { class: "ai-box" }, writeControl(sync, {
    kind: "summary", id: key, path: summaryPath(key), label: "AI summary from the full text",
    done: (f, since) => f && (f.status !== "failed" || (f.at ?? 0) > since),     // an old failure doesn't count
    onReady: () => { if (ctx.alive()) paperPage(ctx, key); },
  }), file?.status === "failed" ? h("p", { class: "note" }, `The last try didn't work${file.error ? ` (${file.error})` : ""}. You can try again.`) : null);
  const noSummary = file?.status === "nofulltext" ? "No AI summary: there's no free full text."
    : sync.getToken() ? control() : "No AI summary yet. Connect GitHub in Settings to have one written from the free full text.";
  const why = feed?.items.includes(it) ? reasons(it, sync.getMe().watch) : [];
  const nodes = readerView(ctx, p, {
    href: paperHref(key), date: it.date ?? it.firstSeen, shareUrl: p.url, saveEntry: saveEntry(it),
    head: h("div", { class: "paper-head" },
      h("p", { class: "chips kicker" }, h("span", { class: "chip" }, "Watching"), h("span", { class: "chip venue" }, it.venue || "Journal"), it.preprint ? h("span", { class: "chip" }, "Preprint") : null, it.date ? h("span", { class: "chip" }, fmtShort(it.date)) : null),
      h("h2", { class: "title" }, it.title), h("p", { class: "authors" }, authorLine(p)),
      why.length ? h("p", { class: "note matched-why" }, "Matched: ", why.join("; ")) : null),
    noSummary,
  });
  wait.replaceWith(...nodes.flat(3).filter(Boolean));
}

/** A legend key: a small dot in a rule's colour. */
function key_(color) { const k = h("span", { class: "key", "aria-hidden": "true" }); k.style.background = color; return k; }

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
    masthead("What to watch", "", sync.getStatus(), { href: "#/library/watching" }),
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
      h("button", { class: "btn", onclick: () => goBack("#/library/watching") }, "Back")),
    msg));
}
