// Runs the science checker (lib/checker.mjs) on written lessons, without changing them: to test a
// checker on lessons whose errors are known, or to re-check a published one. The checker sees only
// the lesson: not who wrote it, nor any earlier review.
//
//   node scripts/check-lesson.mjs data/lessons/bakeoff/ml-042-glm-5.3.json[,…] [--models opencode/kimi-k3.1-pro] [--runs 2]
//
// Writes data/lessons/work/checks/<lesson file>--<model>--<run>.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename } from "node:path";
import { openLedger } from "./lib/ledger.mjs";
import { redact } from "./lib/papers.mjs";
import { checkScience } from "./lib/checker.mjs";
import { provider } from "./lib/provider.mjs";

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const files = (args[0] ?? "").split(",").map((f) => f.trim()).filter((f) => /^data\/lessons\/[\w./-]+\.json$/.test(f) && !f.includes(".."));
if (!files.length) { console.error("usage: check-lesson.mjs data/lessons/<file>.json[,…] [--models …] [--runs n]"); process.exit(2); }
const models = arg("--models", provider().checkers.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const runs = Math.min(3, Number(arg("--runs", "1")) || 1);
const OUT = new URL("../data/lessons/work/checks/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const ledger = openLedger("lessons");

let failed = 0;
await Promise.all(files.flatMap((f) => models.flatMap((model) => Array.from({ length: runs }, async (_, k) => {
  const name = `${basename(f, ".json")}--${model.replace(/^.*\//, "")}--${k + 1}`;
  const t0 = Date.now();
  try {
    const r = await checkScience(JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8")), { label: name, models: [model], session: `paperoftheday-check-${k + 1}` });
    writeFileSync(new URL(`${name}.json`, OUT), JSON.stringify({ file: f, model: r.model, tokens: r.tokens, seconds: Math.round((Date.now() - t0) / 1000), ...r.out }, null, 1) + "\n");
    console.log(`${name}: ${r.out.claims.length} claims, ${r.out.issues.length} problems`);
  } catch (e) { failed++; console.warn(`${name}: ${redact(e.message)}`); }
}))));
console.log(ledger.report());
if (failed) process.exit(1);
