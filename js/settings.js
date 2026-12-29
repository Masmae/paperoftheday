// Settings: appearance; your data in this browser (back up and restore); connecting this device to
// GitHub so watch rules are saved to data/me.json, where the daily run reads them, and so lessons
// and summaries can be written on demand (learning stays on this device); and how the daily run is doing.
import { h, masthead, kids, getJSON, fmtShort, loading, store, announce, download, toast, savedList, readingAll, notesAll, localToday } from "./dom.js";
import { makeBackup, mergeKey, readBackup } from "./backup.js";
import { redact } from "./redact.js";
import { notebook, ideas, chapters } from "./progress.js";

const SYNC = {
  synced: "Synced: your watch rules are saved to GitHub.",
  saving: "Saving to GitHub…",
  local: "Saved on this device only.",
};

const THEMES = [["auto", "Automatic"], ["light", "Light"], ["dark", "Dark"]];
/** Appearance: follow the system, or always light or dark. Saved in this browser (potd.theme). */
function appearance() {
  const group = h("div", { class: "segmented", role: "group", "aria-labelledby": "appearance-h" });
  const draw = () => {
    const now = store.get("theme", "auto");
    group.replaceChildren(...THEMES.map(([key, label]) => h("button", { class: "seg", "aria-pressed": String(now === key), onclick: () => {
      store.set("theme", key);
      window.potdTheme?.apply();
      draw();
      announce(`Appearance: ${label}.`);
    } }, label)));
  };
  draw();
  return [h("h2", { class: "section-title", id: "appearance-h" }, "Appearance"), group,
    h("p", { class: "note" }, "Automatic follows your device's light or dark setting.")];
}

/** Data and backup: what this browser keeps, and a file to move it to another device. */
function dataBackup(ctx) {
  const nb = notebook();
  const n = { saved: savedList().length, read: Object.keys(readingAll()).length, notes: Object.keys(notesAll()).length, lessons: Object.values(chapters()).filter((c) => c?.read).length, writing: ideas().length + nb.checks.length + nb.entries.length };
  const msg = h("p", { class: "note", role: "status" });
  const file = h("input", { type: "file", accept: "application/json,.json", class: "sr-only", tabindex: "-1", "aria-hidden": "true", onchange: async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const data = readBackup(JSON.parse(await f.text()));
      for (const [k, v] of Object.entries(data)) {
        if (k === "me") { await ctx.sync.update((m) => Object.assign(m, mergeKey("me", m, v)), "Restore progress from a backup"); continue; }
        store.set(k, mergeKey(k, store.get(k, null), v));
      }
      toast("Restored. Your saved papers, notes, notebook, history and learning are merged in.");
      if (ctx.alive()) showSettings(ctx);
    } catch (e) { msg.textContent = `Couldn't restore: ${e.message}.`; }
    file.value = "";
  } });
  return [h("h2", { class: "section-title", id: "data-h" }, "Data and backup"),
    h("p", { class: "note" }, `This browser keeps ${n.saved} saved paper${n.saved === 1 ? "" : "s"}, the reading history of ${n.read}, notes on ${n.notes}, ${n.lessons} lesson${n.lessons === 1 ? "" : "s"} read with their review schedule, and ${n.writing} notebook entr${n.writing === 1 ? "y" : "ies"}. None of it is published.`),
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: () => {
        download(`paperoftheday-backup-${localToday()}.json`, JSON.stringify(makeBackup((k) => store.get(k, null)), null, 1), "application/json");
        msg.textContent = "Backup downloaded. It has no GitHub token in it.";
      } }, "Export backup"),
      h("button", { class: "btn", onclick: () => file.click() }, "Restore from a file"), file),
    msg,
    h("p", { class: "note" }, "Restoring merges the file with what's here, so nothing is lost. Citations of saved papers export from Library → Saved.")];
}

export function showSettings(ctx) {
  const { view, sync } = ctx;
  const st = sync.getStatus();
  const hasToken = !!sync.getToken();
  const input = h("input", { id: "token", type: "password", class: "field", placeholder: "github_pat_…", autocomplete: "off", spellcheck: "false" });
  const msg = h("p", { class: "note", role: "status" });
  const save = h("button", { class: "btn primary", onclick: async () => {
    save.disabled = true; msg.textContent = "Checking…";
    const ok = await sync.setToken(input.value);
    save.disabled = false;
    msg.textContent = ok ? "Connected. Your watch rules now save to GitHub." : `Didn't work: ${sync.getStatus().message}. Check the token's repository and permission.`;
    if (ok) setTimeout(() => { if (ctx.alive()) showSettings(ctx); }, 900);
  } }, "Connect");
  const pipeline = h("div", {}, loading());
  view.replaceChildren(...kids(
    masthead("Settings", "", st, { href: "#/", label: "Back" }),
    appearance(),
    dataBackup(ctx),
    h("h2", { class: "section-title" }, "GitHub connection"),
    h("p", { class: st.state === "error" ? "warn" : "" }, st.state === "error" ? `⚠ Not saved to GitHub: ${st.message}.` : SYNC[st.state] ?? ""),
    h("p", {}, hasToken
      ? "Watch rules are saved to data/me.json (public), which the daily run uses. Your learning, answers, notes, history and saved papers are never sent."
      : "Optional. Everything works without it. Connecting lets the daily run see your watch rules (saved to the public data/me.json) and lets you have Watching summaries, lessons and advanced lessons written on demand. Your learning stays on this device either way."),
    hasToken
      ? [h("p", { class: "note" }, "Fine-grained tokens expire on the date you chose when you made yours. When saving starts failing with “token rejected”, make a new one with the same steps and paste it here."),
        h("div", { class: "actions" }, h("button", { class: "btn", onclick: async () => { await sync.setToken(""); if (ctx.alive()) showSettings(ctx); } }, "Disconnect this device"))]
      : h("details", { class: "fold connect", open: st.state === "error" },
        h("summary", {}, "Connect GitHub"),
        h("ol", { class: "steps" },
          h("li", {}, "Open ", h("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener noreferrer" }, "GitHub → new fine-grained token"), "."),
          h("li", {}, "Name it ", h("b", {}, "paperoftheday app"), ", and set an expiration (up to a year)."),
          h("li", {}, "Repository access: ", h("b", {}, "Only select repositories"), " → ", h("b", {}, "paperoftheday"), "."),
          h("li", {}, "Permissions → Repository → ", h("b", {}, "Contents: Read and write"), ". Nothing else."),
          h("li", {}, "Generate, copy, and paste it here.")),
        h("label", { class: "label", for: "token" }, "GitHub token"),
        h("div", { class: "row" }, input, save), msg,
        h("p", { class: "note" }, "The token is stored only in this browser. It can edit only this one repo, and you can revoke it on GitHub anytime.")),
    h("h2", { class: "section-title" }, "Daily run"),
    pipeline));
  Promise.all([getJSON("data/status.json"), getJSON("data/learn/writing.json").catch(() => null)]).then(([s, w]) => { if (ctx.alive()) pipeline.replaceChildren(...pipelineRows(s, w)); })
    .catch(() => { if (ctx.alive()) pipeline.replaceChildren(h("p", { class: "note" }, "No report yet. It appears after the next daily run.")); });
}

/** What the last daily run did: when, whether the AI curator and summaries worked, and the sources. */
function pipelineRows(raw, writing) {
  // A second layer: provider error text is shown only without links or ids (the daily run redacts it too).
  const clean = (v) => (typeof v === "string" ? redact(v) : Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);
  const s = clean(raw);
  const when = (iso) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const rows = [];
  const row = (k, ...v) => rows.push(h("dt", {}, k), h("dd", {}, ...v));
  if (s.run) row("Last update", `${when(s.run.at)}${s.run.picked?.length ? ` · picked ${s.run.picked.map(fmtShort).join(", ")}` : ""}${s.run.error ? ` · ⚠ ${s.run.error}` : ""}`);
  const c = s.curator, ai = s.ai ?? {};
  if (!ai.configured) row("AI curator", "Off: the repo has no GEMINI_API_KEY secret, so papers are picked by relevance score and get no AI summary.");
  else if (c?.ok && ai.state !== "denied") row("AI curator", `Working (${c.model}).`);
  else row("AI curator", h("span", { class: "bad" }, "⚠ Not answering"),
    `${c?.downSince ? ` since ${fmtShort(c.downSince)}` : ""}: ${ai.state === "denied" ? ai.error : c?.error ?? ai.error ?? "unknown error"}.`,
    c?.lastOk ? ` Last AI pick: ${fmtShort(c.lastOk)}.` : "");
  if (ai.state === "limited") row("AI usage", `⚠ ${ai.error}.`);
  if (s.spend) {
    // The ledger's total when the daily run last wrote it (UTC month; it starts again on the 1st).
    const thisMonth = new Date().toISOString().slice(0, 7) === s.spend.month;
    row("AI spend this month", `$${(thisMonth ? s.spend.usd : 0).toFixed(2)} of $${s.spend.budget.toFixed(2)}${thisMonth ? ` (lessons $${s.spend.lessons.toFixed(2)}; as of ${fmtShort(s.spend.at.slice(0, 10))})` : ""}.`);
  }
  if (writing) {
    const w = clean(writing), month = w.meters?.find((m) => m.name === "month");
    row("Lessons", `${w.written.length} written${w.held.length ? `, ${w.held.length} held back because a check still found a problem (${w.held.map((x) => x.id).join(", ")})` : ""}. ${w.automatic ? `Up to ${w.automatic} a day are written automatically.` : "Automatic writing is off."}`);
    if (month) row("Lesson allowance", `${month.used}% of this month's ${w.provider} allowance used, as of ${fmtShort(w.updated.slice(0, 10))}; it renews ${fmtShort(month.resetsAt.slice(0, 10))}. One lesson takes about ${Math.round(w.perLesson)}%.`);
    if (w.blocked) row("Lesson writing", h("span", { class: "bad" }, "⚠ Stopped"), `: ${w.provider} refused a request (${w.blocked.why}).`);
  }
  if (s.summaries) {
    const sm = s.summaries, total = sm.ok + sm.nofulltext + sm.failed + (sm.nokey ?? 0) + (sm.unchecked ?? 0);
    row("AI summaries", `${sm.ok} of ${total} papers on ${fmtShort(sm.date)}${sm.nofulltext ? ` (${sm.nofulltext} without free full text)` : ""}.`);
  }
  if (s.enrich?.tried) row("Brought up to date", `${s.enrich.ok} older summaries and ${s.enrich.figures} key figures on ${fmtShort(s.enrich.date)}.`);
  if (s.summariesMissing) row("Still missing", `${s.summariesMissing} summaries that failed. They're added a few each day once the AI answers again.`);
  if (s.sources) {
    // The sources as a small bar chart: one bar per source, scaled to the biggest.
    const src = Object.entries(s.sources).filter(([k]) => k !== "date");
    const max = Math.max(1, ...src.map(([, v]) => v.count));
    row("Sources", h("ul", { class: "bars" }, src.map(([k, v]) => {
      const bar = h("i", { "aria-hidden": "true" });
      bar.style.width = `${Math.max(2, (100 * v.count) / max)}%`;
      return h("li", {}, h("span", { class: "k" }, k), h("span", { class: "track" }, bar), h("span", { class: "v" }, `${v.count.toLocaleString()}${v.error ? " ⚠" : ""}`));
    })));
  }
  return [h("dl", { class: "status-list" }, rows)];
}
