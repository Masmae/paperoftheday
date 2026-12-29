import { test } from "node:test";
import assert from "node:assert/strict";
import { mayUseFullText, mainText } from "../scripts/lib/evidence.mjs";
import { pieces, questionCheckPrompt, textCheckPrompt } from "../scripts/lib/checker.mjs";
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

test("every question reaches the question checker, and no question is left in the text check", () => {
  const C = chapter(), p = pieces(C);
  const checks = C.sections.flatMap((s) => s.blocks).filter((b) => b.type === "check");
  assert.equal(p.questions.length, checks.length + C.quiz.length + C.reviewItems.length);
  for (const q of [...checks, ...C.quiz, ...C.reviewItems]) {
    assert.ok(questionCheckPrompt(C).includes(JSON.stringify(q.prompt).slice(1, -1)));
    assert.ok(!textCheckPrompt(C).includes(JSON.stringify(q.prompt).slice(1, -1)));
  }
});
