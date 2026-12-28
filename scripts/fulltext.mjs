// The open full text of each day's papers, for Listen → Full paper (no AI). For every paper of the
// newest days without a file yet, fetches the structured full text and writes data/fulltext/<date>.json
// (the pick) or <date>-<n>.json (runner-up n): { status: "ok", source, license, link, sections } only when
// its licence allows sharing (Creative Commons or public domain); otherwise { status: "none", reason },
// so it isn't fetched again. Papers without such text are read from their summary and abstract.
//
//   node scripts/fulltext.mjs [--limit 40]
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { fullText } from "./lib/papers.mjs";

const DATA = new URL("../data/", import.meta.url);
const OUT = new URL("fulltext/", DATA);
mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2);
const LIMIT = Number(args[args.indexOf("--limit") + 1] || 40) || 40;
const days = readdirSync(DATA).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();

/** The file name for a day's pick (n = null) or runner-up n; the app uses the same rule (js/reader.js). */
export const fulltextFile = (date, n) => `${date}${n == null ? "" : `-${n}`}.json`;

let tried = 0, ok = 0;
outer: for (const f of days) {
  const rec = JSON.parse(readFileSync(new URL(f, DATA), "utf8"));
  for (const [i, p] of [rec.paper, ...(rec.also ?? [])].entries()) {
    if (!p) continue;
    const file = new URL(fulltextFile(rec.date, i ? i - 1 : null), OUT);
    if (existsSync(file)) continue;
    if (tried++ >= LIMIT) break outer;
    const ft = await fullText(p).catch(() => null);
    let out;
    if (!ft) out = { status: "none", reason: "no open full text" };
    else if (!ft.license?.open) out = { status: "none", reason: ft.license?.name ? `licence: ${ft.license.name}` : "no open licence stated" };
    else if (!ft.sections?.length) out = { status: "none", reason: "no structured text (PDF only)" };
    else { out = { status: "ok", title: p.title, source: ft.source, license: ft.license, link: ft.link ?? p.url, sections: ft.sections }; ok++; }
    writeFileSync(file, JSON.stringify({ date: rec.date, ...out }) + "\n");
    console.log(`${rec.date}${i ? `/${i - 1}` : ""}: ${out.status}${out.reason ? ` (${out.reason})` : ""} · ${p.title.slice(0, 70)}`);
  }
}
console.log(`full text: ${ok} readable of ${Math.min(tried, LIMIT)} checked`);
