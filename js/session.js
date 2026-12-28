// The morning session (#/session) and journal club (#/session/club/<id>): one step at a time, with
// a progress bar, Back and Continue. Every answer is saved as it's given and the step you're on is
// remembered, so closing the app and coming back resumes exactly there (js/plan.js). Also Today's
// session card and journal-club card.
import { h, icon, kids, localToday, fmtShort, announce, getJSON, toast } from "./dom.js";
import { planSession, planClub, currentSession, nextLesson, offerClub, paperFor, MODES } from "./plan.js";
import { reviewQueue, dueSkills, pickItem, nextDue, MORNING } from "./retrieval.js";
import { STATE_LABEL } from "./mastery.js";
import { skillOf } from "./course.js";
import { loadCourse, loadLesson, loadItems, loadArchive, loadClub, termLookup } from "./coursedata.js";
import * as P from "./progress.js";
import { choice, reviewItem, explanation, diagram, workedExample, fadedExample, codeBlock, transfer, applyToWork, teachBack, inline, rich } from "./blocks.js";
import { mathText as m } from "./math.js";
import { specimen } from "./art.js";
import { seedOf } from "./look.js";

const APPLYISH = new Set(["apply", "transfer", "diagnose"]);

/** Everything a plan needs, and the plan for today (saved, or fresh). */
async function today(latestDate) {
  const data = await loadCourse();
  const { course, index, specs } = data;
  const [items, papers] = await Promise.all([loadItems(), loadArchive().catch(() => [])]);
  const d = localToday(), sched = P.schedule(), recs = P.skillRecords();
  const areaOf = (s) => skillOf(course, s)?.area;
  const versions = Object.fromEntries(Object.entries(index.lessons).map(([id, l]) => [id, l.version]));
  const build = async () => {
    const id = nextLesson(course, new Set(Object.keys(index.lessons)), new Set(Object.keys(P.finished())));
    const lesson = id ? await loadLesson(id) : null;
    const recall = reviewQueue(sched, items, areaOf, d, 7);
    const used = new Set(recall.slice(0, MORNING).map((r) => r.skill));
    const learned = Object.keys(recs).filter((s) => recs[s].state !== "none" && !used.has(s) && items[s]?.some((it) => APPLYISH.has(it.kind)));
    const appSkill = learned.sort((a, b) => String(sched[a]?.last ?? "").localeCompare(String(sched[b]?.last ?? "")))[0];
    const application = appSkill ? { skill: appSkill, item: pickItem(sched[appSkill], items[appSkill].filter((it) => APPLYISH.has(it.kind))) } : null;
    const row = lesson ? paperFor(specs.get(lesson.id), papers, latestDate) : null;
    const link = lesson?.paperLinks?.[0];
    const paper = row && link ? { href: `#/day/${row.date}${row.also == null ? "" : `/${row.also}`}`, date: row.date, also: row.also ?? null, title: row.title, question: link.evidenceQuestion, lookFor: link.lookFor ?? [], concept: link.concept } : null;
    return planSession({ mode: P.mode(), lesson, recall, application, paper, backlog: dueSkills(sched, d).filter((s) => items[s]?.length).length });
  };
  const saved = P.savedSession();
  if (saved?.day === d && saved.done) return { ...data, items, state: saved, done: true };
  const state = currentSession(saved, d, () => null, versions);
  if (!state.plan) {                          // nothing to resume: plan today's session now
    state.plan = await build();
    P.saveSession(state);
  }
  const lesson = state.plan.lessonId ? await loadLesson(state.plan.lessonId) : null;
  return { ...data, items, state, lesson, done: !!state.done };
}

/** What a plan contains, in a line: "2 recall questions · 1 worked example · 1 research decision". */
function contents(plan) {
  const n = (k) => plan.steps.filter((s) => s.kind === k).length;
  const parts = [];
  const r = n("recall");
  if (r) parts.push(`${r} recall question${r === 1 ? "" : "s"}`);
  if (n("worked")) parts.push("1 worked example");
  if (n("faded")) parts.push("1 problem to solve");
  if (n("evidence")) parts.push("1 research decision");
  else if (n("check") && plan.kind !== "review") parts.push(`${n("check")} check${n("check") === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** Today's morning session card: the question, Start or Resume, and the session length. */
export function sessionCard(ctx, latestDate) {
  const box = h("section", { class: "card session-card", "aria-labelledby": "sess-h" }, h("p", { class: "loading" }, h("span", { class: "spinner", "aria-hidden": "true" }), "Planning your session…"));
  const draw = async () => {
    let t;
    try { t = await today(latestDate); } catch { box.replaceChildren(h("p", { class: "note" }, "Couldn't load the course. Check your connection.")); return; }
    if (!ctx.alive()) return;
    const mode = t.state.plan.mode ?? P.mode();
    const lessonTitle = t.lesson?.title, q = t.lesson?.question;
    const modeSeg = h("div", { class: "segmented small", role: "group", "aria-label": "Session length" }, MODES.map((mm) => h("button", { class: "seg", "aria-pressed": String(mm === P.mode()), onclick: () => {
      if (mm === P.mode()) return;
      P.setMode(mm);
      const s = P.savedSession();
      if (s && s.day === localToday() && !s.done && s.at === 0) P.saveSession(null);      // not started yet: re-plan at the new length
      draw();
    } }, `${mm} min`)));
    if (t.done) {
      const due = nextDue(P.schedule(), localToday());
      box.replaceChildren(h("p", { class: "k" }, "Today"), h("h2", { id: "sess-h", class: "sess-title" }, icon("check"), " Morning session done"),
        h("p", { class: "note" }, due ? `Next review ${due.date === localToday() ? "today" : fmtShort(due.date)}.` : "Your review schedule starts with your first lesson."),
        h("div", { class: "actions" }, h("a", { class: "btn", href: "#/learn/practice" }, "Practice more"), h("a", { class: "btn", href: "#/learn" }, "Learn")));
      return;
    }
    if (!t.state.plan.steps.length) {
      box.replaceChildren(h("p", { class: "k" }, "Today"), h("h2", { id: "sess-h", class: "sess-title" }, "Nothing to study yet"), h("p", { class: "note" }, "The first lessons are on their way. Read today's paper meanwhile."));
      return;
    }
    const started = t.state.at > 0;
    const review = t.state.plan.kind === "review";
    const unit = t.lesson ? t.specs.get(t.lesson.id)?.unit : null;
    box.replaceChildren(
      // The Stain slide label: the session and the unit, and a stained specimen (decorative, seeded by the lesson).
      h("div", { class: "slide-top", "aria-hidden": "true" }, h("div", { class: "frost" }, h("span", {}, `Today · ${mode} min`), h("span", {}, review ? "Review" : unit ? `Unit ${unit.n}` : "")),
        h("div", { class: "glass" }, specimen(seedOf(t.lesson?.id ?? "review"), "he"))),
      h("p", { class: "k" }, review ? "Morning session" : `Unit ${unit?.n}: ${unit?.title}`),
      h("h2", { id: "sess-h", class: "sess-title" }, review ? "A review morning" : m(lessonTitle)),
      h("p", { class: "sess-q" }, review ? "Several skills are due. Today keeps what you've learned instead of adding something new." : m(q)),
      h("a", { class: "btn primary big", href: "#/session" }, started ? `Resume · step ${t.state.at + 1} of ${t.state.plan.steps.length}` : "Start morning session"),
      h("p", { class: "note" }, contents(t.state.plan)),
      started ? null : h("div", { class: "sess-modes" }, h("span", { class: "chips-label" }, "Length"), modeSeg));
  };
  draw();
  return box;
}

/** A journal-club card on Today when one is offered (a strong case today, or at least weekly). */
export function clubCard(ctx) {
  const box = h("section", { class: "card club-card", "aria-labelledby": "club-h" });
  (async () => {
    let data;
    try { data = await loadCourse(); } catch { return; }
    const id = offerClub(data.index.clubs, localToday(), P.clubsDone());
    if (!id || !ctx.alive()) return;
    const c = data.index.clubs[id], st = P.clubState(id);
    box.replaceChildren(h("p", { class: "k" }, "Journal club · 12 min"), h("h2", { id: "club-h", class: "sess-title small" }, m(c.title)),
      h("p", { class: "note" }, "Paper first: predict what would convince you, inspect the evidence, learn the missing idea, critique, give a verdict."),
      h("a", { class: "btn", href: `#/session/club/${id}` }, st?.at ? `Resume · step ${st.at + 1} of 6` : "Start journal club"));
  })();
  return box;
}

// ---------------------------------------------------------------- the session page

const KIND_LABEL = { recall: "Recall", predict: "Predict", learn: "Learn", check: "Check", worked: "Worked example", faded: "Your turn", deep: "Go deeper",
  evidence: "Today's evidence", transfer: "A new case", apply: "Apply it", teachBack: "Explain it back", finish: "Done",
  "club-predict": "Predict", "club-evidence": "The evidence", "club-primer": "The idea you need", "club-critique": "Critique", "club-verdict": "Your verdict", "club-finish": "Done" };

export async function sessionPage(ctx, sub, id) {
  const { view } = ctx;
  const wait = h("p", { class: "loading" }, h("span", { class: "spinner", "aria-hidden": "true" }), "Loading…");
  view.replaceChildren(wait);
  let env;
  try {
    if (sub === "club") {
      const club = await loadClub(id);
      if (!club) { view.replaceChildren(h("p", { class: "empty" }, "This journal club isn't available."), h("a", { class: "btn", href: "#/" }, "Back to Today")); return; }
      const saved = P.clubState(id);
      const state = saved?.plan?.version === (club.version ?? 1) ? saved : { day: localToday(), plan: planClub(club), at: 0, answers: {}, done: false };
      env = { kind: "club", club, state, save: (s) => P.saveClub(id, s), lookup: await termLookup(club.conceptPrimer?.terms ?? []) };
    } else {
      const index = await getJSON("data/index.json").catch(() => ({ days: [] }));
      const t = await today(index.days[0]?.date ?? null);
      if (t.done || !t.state.plan.steps.length) { location.replace("#/"); return; }
      env = { kind: "lesson", ...t, save: P.saveSession, lookup: await termLookup(t.lesson?.glossary ?? []) };
    }
  } catch { if (ctx.alive()) view.replaceChildren(h("p", { class: "empty" }, "Couldn't load the session. Check your connection."), h("button", { class: "btn", onclick: () => sessionPage(ctx, sub, id) }, "Try again")); return; }
  if (!ctx.alive()) return;
  runSession(ctx, env);
}

function runSession(ctx, env) {
  const { view } = ctx;
  let state = env.state;
  const steps = state.plan.steps;
  const bar = h("div", { class: "sess-progress", role: "progressbar", "aria-label": "Session progress", "aria-valuemin": "0", "aria-valuemax": String(steps.length) }, h("i", {}));
  const count = h("span", { class: "sess-count" });
  const head = h("header", { class: "sess-bar" },
    h("a", { class: "icon-btn close", href: "#/", "aria-label": "Close the session (it's saved)" }, icon("cross")), bar, count);
  const stage = h("div", { class: "stage" });
  const back = h("button", { class: "btn", onclick: () => go(state.at - 1) }, icon("back"), "Back");
  const next = h("button", { class: "btn primary", onclick: () => go(state.at + 1) }, "Continue", icon("next"));
  const nav = h("div", { class: "step-nav" }, back, next);
  view.replaceChildren(head, stage, nav);

  const save = () => env.save(state);
  /** Records an answer for the current step (saved at once). */
  const answer = (key, a) => { state = { ...state, answers: { ...state.answers, [key]: a } }; save(); };
  const ready = (on) => { next.disabled = !on; };

  function go(to) {
    to = Math.max(0, Math.min(steps.length - 1, to));
    state = { ...state, at: to, done: state.done || steps[to].kind.endsWith("finish") };
    save();
    draw(true);
  }

  function draw(moved = false) {
    const st = steps[state.at];
    bar.firstChild.style.transform = `scaleX(${(state.at + 1) / steps.length})`;
    bar.setAttribute("aria-valuenow", String(state.at + 1));
    count.textContent = `${state.at + 1}/${steps.length}`;
    back.hidden = state.at === 0 || st.kind.endsWith("finish");
    next.hidden = st.kind.endsWith("finish");
    ready(true);
    const title = h("h1", { class: "step-label", tabindex: "-1" }, KIND_LABEL[st.kind] ?? st.kind, st.kind === "recall" ? h("span", { class: "of" }, ` · ${steps.slice(0, state.at + 1).filter((s) => s.kind === "recall").length} of ${steps.filter((s) => s.kind === "recall").length}`) : null);
    stage.replaceChildren(title, ...kids(env.kind === "club" ? clubStep(st) : lessonStep(st)));
    if (moved) { scrollTo(0, 0); title.focus({ preventScroll: true }); }
  }

  // ---- lesson / review steps
  function lessonStep(st) {
    const L = env.lesson, a = state.answers[st.key];
    switch (st.kind) {
      case "recall": {
        const it = env.items[st.skill]?.find((x) => x.id === st.item);
        if (!it) return [h("p", { class: "note" }, "This question is no longer available. Continue.")];
        if (!a) ready(false);
        return [h("p", { class: "note skill-line" }, st.application ? "Apply a skill you've learned: " : "From ", h("b", {}, skillOf(env.course, st.skill)?.label ?? st.skill)),
          reviewItem(it, { prior: a, label: st.application ? "Apply" : "Recall", onDone: (r) => { answer(st.key, r); P.reviewed(st.skill, it, r); ready(true); } })];
      }
      case "predict": {
        if (!a) ready(false);
        return [h("p", { class: "lede" }, ...inline(L.opening.scenario)), L.opening.data ? diagram({ template: "table", data: L.opening.data, caption: L.opening.data.illustrative ? "Illustrative numbers." : `Data: ${L.opening.data.source}`, alt: "The numbers for this prediction." }) : null,
          choice(L.opening.prediction, { key: `${L.id}:predict`, label: "Commit to an answer first", prior: a, onAnswer: (r) => { answer(st.key, r); ready(true); } }),
          h("p", { class: "note" }, "Predicting first, even wrongly, makes the explanation stick.")];
      }
      case "learn": case "deep":
        return st.blocks.map((i) => {
          const b = L.blocks[i];
          return b.type === "explanation" ? explanation(b, env.lookup) : b.type === "diagram" ? diagram(b) : b.type === "code" ? codeBlock(b) ?? h("p", { class: "note" }, "(A code example for this step is still being checked.)") : null;
        });
      case "check": {
        const b = L.blocks[st.blocks[0]];
        if (!a) ready(false);
        return [choice(b, { key: `${L.id}:${st.key}`, prior: a, onAnswer: (r) => { answer(st.key, r); P.attempt(L.skills, { item: `${L.id}:${st.key}`, ok: r.ok, independent: false }); if (!r.ok) P.recordMiss(L.id, b.misconception); ready(true); } })];
      }
      case "worked": {
        const b = L.blocks[st.blocks[0]];
        if (!a) ready(false);
        return [workedExample(b, { prior: a, onDone: (r) => { answer(st.key, r); P.introduce(L.skills); ready(true); } })];
      }
      case "faded": {
        const b = L.blocks[st.blocks[0]];
        if (!a) ready(false);
        return [fadedExample(b, {
          prior: a, followUpPrior: state.answers[`${st.key}:follow`],
          onResult: (r) => { answer(st.key, r); P.attempt(L.skills, { item: `${L.id}:faded`, ok: r.ok, hinted: r.hinted, independent: true }); ready(true); },
          onFollowUp: (r) => { answer(`${st.key}:follow`, r); if (!r.ok) P.recordMiss(L.id, b.followUp?.misconception); },
        })];
      }
      case "evidence": return evidenceStep(st, a);
      case "transfer": {
        if (!a) ready(false);
        return [transfer(L.transfer, { key: L.id, prior: a, onAnswer: (r) => { answer(st.key, r); P.attempt(L.skills, { item: `${L.id}:transfer`, ok: r.ok, hinted: !!r.hinted, independent: true }); ready(true); } })];
      }
      case "apply": return [applyToWork(L.applyToWork, { saved: !!a, onSave: (text) => { answer(st.key, { saved: true }); P.saveCheck(text, L.id, L.title); toast("Saved to Library → Notebook."); } })];
      case "teachBack":
        return [teachBack(L.teachBack, { prior: a, onSave: (r) => { answer(st.key, r); if (r.text) P.saveEntry({ kind: "teachBack", ref: L.id, title: L.title, prompt: L.teachBack.prompt, text: r.text, rating: `${r.points.length}/${L.teachBack.essentialPoints.length}` }); } })];
      case "finish": return finishStep();
      default: return [];
    }
  }

  function evidenceStep(st, a) {
    const p = st.paper, box = h("div", {});
    const panel = h("div", { class: "evidence-panel" }, h("p", { class: "loading" }, h("span", { class: "spinner", "aria-hidden": "true" }), "Loading the paper…"));
    getJSON(`data/${p.date}.json`).then((rec) => {
      const paper = p.also == null ? rec.paper : rec.also?.[p.also];
      const sm = paper?.summary;
      const ev = sm?.evidence ?? {};
      const rows = [["Strongest result", sm?.result], ["Data", ev.data], ["Compared with", ev.comparator], ["Validation", ev.validation], ["Metric", ev.metric], ["Limitation", ev.limitation]].filter(([, v]) => v);
      panel.replaceChildren(h("p", { class: "src-line" }, h("span", { class: "k" }, "From the AI summary"), h("span", {}, sm?.source ? `of the ${sm.source}` : "")),
        rows.length ? h("dl", { class: "ev-dl" }, rows.map(([k, v]) => [h("dt", {}, k), h("dd", {}, m(v))])) : h("p", { class: "note" }, "This paper has no summary; open it to read the methods."));
    }).catch(() => panel.replaceChildren(h("p", { class: "note" }, "Couldn't load the paper (offline?). You can still answer from memory or open it later.")));
    const ta = h("textarea", { class: "field", rows: "3", placeholder: "Your answer (optional, stays on this device)", "aria-label": "Your answer" });
    ta.value = a?.text ?? "";
    const out = h("div", { class: "explain" });
    const RATES = [["answered", "I could answer it"], ["notreported", "Not sufficiently reported"], ["unsure", "Not sure"]];
    const reveal = (picked) => {
      btn.remove();
      out.replaceChildren(h("p", { class: "verdict" }, "What a good answer considers"), h("ul", { class: "rubric" }, (p.lookFor.length ? p.lookFor : ["What the paper reports, and where"]).map((x) => h("li", {}, ...inline(x)))),
        h("p", { class: "note" }, "If the paper doesn't say, “not sufficiently reported” is a valid answer."),
        h("div", { class: "rate", role: "group", "aria-label": "Your answer was" }, RATES.map(([k, t]) => h("button", { class: "btn" + (picked === k ? " on" : ""), "aria-pressed": String(picked === k), disabled: !!picked, onclick: () => {
          const r = { text: ta.value.trim(), rating: k };
          answer(st.key, r);
          P.saveEntry({ kind: "evidence", ref: `${env.lesson.id}:${p.href}`, title: p.title, prompt: p.question, text: r.text, rating: t });
          reveal(k); ready(true);
        } }, t))));
    };
    const btn = h("button", { class: "btn primary", onclick: () => reveal(null) }, "Reveal what to look for");
    if (!a) ready(false);
    box.append(h("p", { class: "note" }, `Connects to: ${p.concept ?? "this lesson"}`), h("h2", { class: "paper-title" }, m(p.title)), panel,
      h("p", { class: "q-label" }, "The question"), h("p", { class: "qtext" }, ...inline(p.question)), ta, btn, out,
      h("p", {}, h("a", { class: "link", href: p.href }, "Open the paper", icon("next"))));
    if (a?.rating) reveal(a.rating);
    return [box];
  }

  function finishStep() {
    if (!state.logged) {
      state = { ...state, logged: true, done: true };
      if (state.plan.kind === "lesson") P.markFinished(state.plan.lessonId);
      P.logSession({ kind: state.plan.kind, mode: state.plan.mode, lessonId: state.plan.lessonId });
      save();
      announce("Session done.");
    }
    const recs = P.skillRecords(), L = env.lesson;
    const recalls = steps.filter((s) => s.kind === "recall").map((s) => state.answers[s.key]).filter(Boolean);
    const right = recalls.filter((r) => r.ok && !r.hinted).length;
    const due = nextDue(P.schedule(), localToday());
    const skills = state.plan.kind === "review" ? [...new Set(steps.filter((s) => s.skill).map((s) => s.skill))] : L?.skills ?? [];
    return [
      h("h2", { class: "sess-title" }, state.plan.kind === "lesson" ? "Lesson done" : "Session done"),
      state.plan.kind === "lesson" ? h("p", { class: "lede" }, "Finishing a lesson isn't the same as mastering it. Your skills move on evidence:") : null,
      skills.length ? h("ul", { class: "skill-states" }, skills.map((s) => h("li", {}, h("span", {}, skillOf(env.course, s)?.label ?? s), h("span", { class: `state ${recs[s]?.state ?? "none"}` }, STATE_LABEL[recs[s]?.state ?? "none"])))) : null,
      recalls.length ? h("p", { class: "note" }, `Recall: ${right} of ${recalls.length} without help.`) : null,
      h("p", { class: "note" }, due ? `Next review: ${due.date === localToday() ? "today" : fmtShort(due.date)} (${due.count} skill${due.count === 1 ? "" : "s"}).` : ""),
      state.plan.kind === "lesson" && state.plan.mode !== 20 && L?.applyToWork ? h("details", { class: "fold" }, h("summary", {}, "One idea to check in your research"),
        applyToWork(L.applyToWork, { saved: !!state.answers.apply, onSave: (text) => { answer("apply", { saved: true }); P.saveCheck(text, L.id, L.title); toast("Saved to Library → Notebook."); } })) : null,
      h("div", { class: "actions" }, h("a", { class: "btn primary", href: "#/" }, "Back to Today"),
        L ? h("a", { class: "btn", href: `#/learn/lesson/${L.id}` }, "Open the lesson") : null,
        h("a", { class: "btn", href: "#/learn/practice" }, "Practice more")),
    ];
  }

  // ---- journal club steps
  function clubStep(st) {
    const C = env.club, a = state.answers[st.key];
    switch (st.kind) {
      case "club-predict": {
        if (!a) ready(false);
        const sd = C.studyDesign;
        return [h("h2", { class: "paper-title" }, m(C.paper.title)), h("p", { class: "lede" }, ...inline(C.researchQuestion)),
          h("dl", { class: "ev-dl" }, [["Population", sd.population], ["Measured with", sd.assay], ["Intervention", sd.intervention], ["Outcome", sd.outcome]].map(([k, v]) => [h("dt", {}, k), h("dd", {}, m(v))])),
          choice(C.prediction, { key: `${C.id}:predict`, label: "Before looking", prior: a, onAnswer: (r) => { answer(st.key, r); ready(true); } })];
      }
      case "club-evidence": {
        if (!a) ready(false);
        const ev = C.evidence;
        return [h("div", { class: "evidence-panel" }, h("p", { class: "src-line" }, h("span", { class: "k" }, ev.figureRef), h("span", {}, ev.source ?? "")),
          h("p", {}, ...inline(ev.observation)), h("dl", { class: "ev-dl" }, [["Metric", ev.metric], ["Compared with", ev.comparator]].filter(([, v]) => v).map(([k, v]) => [h("dt", {}, k), h("dd", {}, m(v))]))),
          h("p", {}, h("a", { class: "link", href: C.paperHref }, "See it in the paper's reader", icon("next"))),
          choice(ev.question, { key: `${C.id}:evidence`, label: "What does this establish?", prior: a, onAnswer: (r) => { answer(st.key, r); ready(true); } })];
      }
      case "club-primer": {
        const cp = C.conceptPrimer;
        return [h("section", { class: "block explanation" }, ...rich(cp.text)),
          cp.terms?.length ? h("dl", { class: "glossary" }, cp.terms.map((g) => [h("dt", {}, g.term), h("dd", {}, ...inline(g.definition))])) : null,
          cp.lesson ? h("p", {}, h("a", { class: "link", href: `#/learn/lesson/${cp.lesson}` }, "The full lesson on this", icon("next"))) : null];
      }
      case "club-critique": {
        if (!a) ready(false);
        const cr = C.critique;
        return [h("p", { class: "q-label" }, "The claim"), h("p", { class: "lede" }, ...inline(cr.claim)),
          choice(cr.question, { key: `${C.id}:critique`, label: "Critique", prior: a, onAnswer: (r) => { answer(st.key, r); ready(true); },
            after: h("div", {}, h("p", { class: "q-label" }, "Other explanations"), h("ul", {}, cr.alternatives.map((x) => h("li", {}, ...inline(x)))),
              h("p", { class: "q-label" }, "Evidence that would settle it"), h("ul", {}, cr.missingEvidence.map((x) => h("li", {}, ...inline(x))))) })];
      }
      case "club-verdict": {
        const v = C.verdict;
        return [teachBack({ prompt: v.prompt, referenceAnswer: v.workedAnswer, essentialPoints: v.rubric }, { prior: a, onSave: (r) => {
          answer(st.key, r);
          if (r.text) P.saveEntry({ kind: "verdict", ref: C.id, title: C.paper.title, prompt: v.prompt, text: r.text, rating: `${r.points.length}/${v.rubric.length}` });
        } })];
      }
      case "club-finish": {
        if (!state.logged) { state = { ...state, logged: true, done: true }; P.markClubDone(C.id); save(); announce("Journal club done."); }
        const verdict = state.answers["verdict"]?.text;
        return [h("h2", { class: "sess-title" }, "Journal club done"),
          verdict ? h("blockquote", { class: "verdict-quote" }, verdict) : null,
          h("p", { class: "note" }, "Your verdict is in Library → Notebook."),
          h("div", { class: "actions" }, h("a", { class: "btn primary", href: "#/" }, "Back to Today"), h("a", { class: "btn", href: C.paperHref }, "Read the paper"))];
      }
      default: return [];
    }
  }

  draw();
  if (state.at > 0 && !state.done) toast(`Resumed at step ${state.at + 1} of ${steps.length}.`, 2400);
}
