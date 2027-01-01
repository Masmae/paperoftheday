import { test } from "node:test";
import assert from "node:assert/strict";
import { mayUseFullText, mainText, arxivText } from "../scripts/lib/evidence.mjs";
import { applyPatches, readReview, settledPrompt, unsettled } from "../scripts/lib/review.mjs";
import { arxivEntries } from "../scripts/lib/find.mjs";

test("arXiv's search answer: id without its version, title and authors; an entry without an id is dropped", () => {
  const xml = `<feed><title>query</title><entry><id>http://arxiv.org/abs/1706.03762v7</id><published>2017-06-12T17:57:34Z</published><title>Attention Is All\n  You Need</title><summary> The dominant &lt;models&gt; </summary><author><name>Ashish Vaswani</name></author><author><name>Noam Shazeer</name></author></entry><entry><title>x</title></entry></feed>`;
  assert.deepEqual(arxivEntries(xml), [{ url: "https://arxiv.org/abs/1706.03762", title: "Attention Is All You Need", year: 2017, firstAuthor: "Vaswani", authors: 2, venue: "arXiv:1706.03762", abstract: "The dominant <models>" }]);
});
import { findSources } from "../scripts/lib/find.mjs";
import { chapter } from "./fixtures/chapter.mjs";

test("full text goes to a model only under CC BY or CC0, never NC, ND or an unstated licence", () => {
  for (const ok of ["cc by", "CC BY", "CC-BY-4.0", "cc0"]) assert.ok(mayUseFullText(ok), ok);
  for (const no of ["cc by-nc", "cc by-nd", "cc by-nc-nd", "CC BY-NC-SA", "cc by-sa", "", null, undefined, "free to read"]) assert.ok(!mayUseFullText(no), String(no));
});

test("an article's main text leaves out its figures and methods", () => {
  const t = mainText("<body><sec><title>Results</title><p>OCT4 binds &lt;here&gt;.</p><fig><caption><p>A caption</p></caption></fig></sec><sec><title>Methods</title><p>We used mice.</p></sec></body>");
  assert.match(t, /OCT4 binds <here>\./);
  assert.ok(!/caption|mice/.test(t), t);
});

test("an arXiv paper's text keeps its formulas and leaves out figures and references", () => {
  const t = arxivText('<html><nav>Menu</nav><article><p>Let <math alttext="x\\in\\mathbb{R}^{d}"><mi>x</mi></math> be a point.</p><figure>Caption</figure><section class="ltx_bibliography"><p>Refs</p></section></article></html>');
  assert.match(t, /Let \$x\\in\\mathbb\{R\}\^\{d\}\$ be a point\./);
  assert.ok(!/Menu|Caption|Refs|<mi>/.test(t), t);
});

test("sources: only openly licensed search results can be picked, and an outage isn't an empty result", async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const work = (n, license) => ({ doi: `10.1/${n}`, pmcid: `PMC${n}`, license, title: `Work ${n}`, pubYear: "2020", abstractText: "Text" });
  globalThis.fetch = async () => new Response(JSON.stringify({ resultList: { result: [work(1, "cc by"), work(2, "cc by-nc"), work(3, "cc by")] } }));
  let shown = "";
  const ask = async (label, prompt) => { if (label === "searches") return { model: "m", out: { searches: ["chromatin", "nucleosome"] } }; const second = shown !== ""; shown += prompt; return { model: "m", out: { picks: second ? [{ n: 0 }] : [{ n: 1 }, { n: 1 }, { n: 7 }, { n: "constructor" }], gaps: "the rest" } }; };
  assert.deepEqual((await findSources("T", "bio", ask)).picks.map((p) => p.title), ["Work 3"]);
  assert.ok(!shown.includes("Work 2"));
  assert.match(shown.split("Choose the works")[2], /\[0\] Work 3/, "a work chosen first competes again, at the top of the second list");
  globalThis.fetch = async () => new Response("no", { status: 404 });
  await assert.rejects(findSources("T", "bio", ask), /searches failed/);
});

test("a review without a list of errors is a failure, and an error nobody calls settled stays open", () => {
  assert.throws(() => readReview({ reject: false }), /list of errors/);
  assert.equal(readReview({ errors: [] }).verdict, "publish");
  assert.equal(readReview({ errors: [{ where: "hook", comment: "a" }] }).verdict, "revise");
  assert.equal(readReview({ reject: true, errors: [] }).verdict, "reject");
  const serious = [{ where: ["hook"], comment: "a", fix: "" }, { where: ["recap[0]"], comment: "b", fix: "" }, { where: [], comment: "c", fix: "" }];
  assert.deepEqual(unsettled({ comments: [{ n: 0, settled: true }, { n: 1, settled: "yes" }] }, serious).map((c) => c.comment), ["b", "c"]);
  const C = chapter(), D = { ...C, hook: "A new hook." }, p = settledPrompt(C, D, serious);
  assert.ok(p.includes("A new hook.") && p.includes(C.recap[0]) && !p.includes(C.recap[1]), "the changed pieces and the named unchanged ones, nothing else");
});

test("a revision changes only the pieces it names, and reports a piece that doesn't exist", () => {
  const C = chapter(), before = structuredClone(C);
  const i = C.sections[0].blocks.findIndex((b) => b.type === "text");
  const { C: D, missing } = applyPatches(C, [
    { where: `sections[0].blocks[${i}]`, value: "New text." }, { where: "[recap[0]]", value: "New line." },
    { where: "quiz[0].note", value: "Added." }, { where: "quiz[0].toString", value: "x" }, { where: "quiz[99]", value: { prompt: "?" } }, { where: "models.tools[0]", value: "a string where an object belongs" }, { where: "constructor", value: "x" }]);
  assert.deepEqual(missing, ["quiz[0].toString", "quiz[99]", "models.tools[0]", "constructor"]);
  assert.deepEqual(C, before, "the original is untouched");
  before.sections[0].blocks[i].text = "New text."; before.recap[0] = "New line."; before.quiz[0].note = "Added.";
  assert.deepEqual(D, before);
  const n = C.sections[0].blocks.length, block = { type: "text", text: "One more." };
  assert.deepEqual(applyPatches(C, [{ where: `sections[0].blocks[${n}]`, value: block }]).C.sections[0].blocks.at(-1), block, "the next block is added");
  assert.deepEqual(applyPatches(C, [{ where: `sections[0].blocks[${n + 1}]`, value: block }]).missing, [`sections[0].blocks[${n + 1}]`]);
  const check = { type: "check", prompt: "?" }, two = { sections: [{ blocks: [{ type: "text", text: "Old." }, check] }] };
  assert.deepEqual(applyPatches(two, [{ where: "sections[0].blocks[0]", value: check }, { where: "sections[0].blocks[1]", value: "New." }, { where: "sections[0].blocks[2]", value: "Last." }]),
    { C: { sections: [{ blocks: [check, { type: "text", text: "New." }, { type: "text", text: "Last." }] }] }, missing: [] }, "a paragraph and a question trade places");
  const table = { type: "diagram", template: "table", data: {} };
  C.sections[0].blocks[i] = { type: "table" };
  assert.deepEqual(applyPatches(C, [{ where: `sections[0].blocks[${i}]`, value: table }]).C.sections[0].blocks[i], table, "a wrong block type can be repaired");
});
