import { test } from "node:test";
import assert from "node:assert/strict";
import { jatsSections } from "../scripts/lib/listen.mjs";

const para = (n) => `Cells respond to signals in many ways, and this paragraph has enough words to count as real text number ${n}.`;
test("full text for Listen: sections with headings, no figures, formulas or citation markers", () => {
  const xml = `<article><body>
    <sec id="s1"><title id="t1">Introduction</title><p>${para(1)} As shown before <xref ref-type="bibr">12</xref>, it matters (<xref>3</xref>; <xref>4</xref>).</p>
      <fig><caption><p>Figure caption text that must not be read aloud at all.</p></caption></fig>
      <sec><title>Nested</title><p>${para(2)} ${para(3)}</p></sec></sec>
    <sec><title>Results</title><p>${para(4)} The value <inline-formula>x^2</inline-formula> rose. ${para(5)} ${para(6)}</p></sec>
  </body></article>`;
  const s = jatsSections(xml);
  assert.deepEqual(s.map((x) => x.heading), ["Introduction", "Results"]);
  assert.ok(!s[0].text.includes("Figure caption"));
  assert.ok(!/\(\s*[;,]*\s*\)/.test(s[0].text) && !s[0].text.includes("12"), s[0].text);
  assert.ok(s[0].text.includes("number 2"), "nested sections belong to their top-level section");
  assert.ok(!s[1].text.includes("x^2"));
  assert.deepEqual(jatsSections("<article><body><p>tiny</p></body></article>"), [], "too little text is no text");
});
