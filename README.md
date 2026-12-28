# Paper of the Day

One genuinely interesting paper every morning: AI for transcriptomics and multiomics, general AI with clear uses in biology, and landmark biotech (AlphaFold-level).

**Read it:** https://masmae.github.io/paperoftheday/. On iPhone, open it in Safari, then tap Share → Add to Home Screen.

**The look:** each day is a new issue with its own cover colour (one per weekday) and an issue number, and the Library lists the back issues. A paper's summary reads like a figure, with lettered panels, and Learn is a tray of teaching slides. Light and dark follow your device, or pick one in **⚙ Settings → Appearance**. The design system is in [DESIGN.md](DESIGN.md).

## How it works

- **When:** [`.github/workflows/daily.yml`](.github/workflows/daily.yml) runs on GitHub's machines three times a day, off the top of the hour (08:17, 11:47 and 16:23 UTC). GitHub often starts scheduled runs hours late or skips them, so the first run normally publishes the day's paper by about 1:30 AM Pacific, and the later ones are quick catch-ups.
  - **Missed days:** each run also fills up to 2 days from the last 45 that have no paper, newest first. A filled day is picked only from papers that were out by then, and its page says it was picked later.
  - **A given day:** on the Actions tab, choose **Run workflow** and enter a **date** (YYYY-MM-DD).
- **Collect:** it gathers recent papers from **bioRxiv/medRxiv** (last 7 days), **arXiv** (ML and quantitative biology, submitted in the last 10 days) and **PubMed** (top journals, last 30 days). All are free public APIs, and no keys are needed. Every request has a time limit, so a slow source can't stall the run.
- **Classics:** **OpenAlex** (free, no key) adds highly cited AI × omics papers from 2016 onward, such as single-cell and spatial deep learning, multiomics, protein models and genome language models. A classic gets a citation bonus, is labelled "Classic · year · citations", and can win at most once every few days.
- **Pool:** papers go into a rolling **3-week pool** (`data/pool.json`), so the pick doesn't have to come from today's batch.
- **Score:** papers need an AI angle together with omics or biotech; landmark biotech counts even without AI. A top journal helps only if the paper has real AI content. Terms match whole words, so "neurodegenerative" isn't "generative" and "reagents" aren't AI agents. The page lists the terms a paper matched under "Matched on".
- **Quality rules:**
  - Rewarded: released code, scale, generalization, independent or wet-lab validation, genuinely new methods.
  - Penalized: reviews and meta-analyses, nomograms and radiomics, hub-gene and signature studies, database and web-server papers, narrow clinical prediction. PubMed's own publication type (Review, Editorial, Comment, …) removes non-research papers whatever their title.
  - Revised preprints: a new version of a preprint first posted more than a month earlier loses points and is labelled "v3 · first posted Feb 2025".
  - Variety: a paper loses points if it's too similar to the last 3 picks.
- **Pick:** the best-ranked paper wins. Without the AI curator, a paper must name an AI method in its title or have a strong AI angle to lead.
- **Never twice:** a paper isn't served again under another arXiv version, as the journal version of a served preprint (or the reverse), or under the same title.
- **Names:** authors are shown in full, and each journal has one name (PubMed's "Nat Methods" and OpenAlex's "Nature Methods" both show as Nature Methods).
- **Optional, the AI curator:** add a `GEMINI_API_KEY` repository secret (Settings → Secrets and variables → Actions) with a key from [Google AI Studio](https://aistudio.google.com/apikey); the free tier is enough. Gemini Flash then reads the top 25 candidates, picks the most interesting one and writes a short "why it matters". Summaries use Flash-Lite first, which has the larger daily allowance.
  - **How it judges:** it scores each candidate on novelty, generality, rigor, relevance and impact.
  - **Models:** Gemini 3.6 Flash, with 3.5 Flash and 3.5 Flash-Lite as backups. Summaries and lessons start with Flash-Lite.
  - **Usage:** about 12K tokens, one request a day.
- **AI summary:** the pick and the three "Also worth a look" papers each get their own page with a structured summary of about 400–550 words: the takeaway, the strongest result, background, what they did, key findings, why it matters and limitations, plus the evidence (data and scale, what it was compared with, validation, the main metric, what it means in practice, and the biggest limitation, citing figures or tables where the paper does), one or two concepts to explain, and which figure shows the main result. All of it comes from the same single request per paper.
  - **Topics and lessons, no AI:** each paper's topic tags (biology, data, method) and the core lessons that explain it come from a fixed vocabulary in `js/topics.js`, matched against the paper and against `learn/course.json`.
  - **Key figure (pilot):** taken only from structured full text that names each figure's image and caption: bioRxiv/medRxiv XML, Europe PMC open access, or arXiv HTML. Each keeps its label, caption, source and licence. Openly licensed figures (Creative Commons) are shown with their credit; anything else is linked, not shown. PDFs are never cropped and figures are never generated.
  - **Bringing older papers up to date:** each run updates up to 10 older papers a day (newest first, last 60 days) with the new summary fields and a key figure, one Flash-Lite request each; it carries on where it stopped. To run it by hand, choose **Run workflow** and tick "enrich", or `node scripts/fetch-papers.mjs --enrich 10`.
  - **Authors:** full author lists are kept (older papers have the first 12), so citations are complete.
  - Summaries are written **only from the open full text**, never from the abstract alone. Sources: bioRxiv/medRxiv XML, falling back to the PDF and then to older versions; arXiv HTML, falling back to the PDF; and Europe PMC open access. PDFs are read with `pdftotext`, which the workflow installs.
  - Papers with free full text are preferred. If the curator's choice has none, the next-best paper that does is picked instead. A paper with no free full text shows no summary.
  - A paper without a summary says why: no free full text, or the AI didn't answer (it's then added later).
  - About 15–17K tokens per summary, so roughly 15–20 requests a day for new papers, plus up to 10 for older ones, within the free tier.
  - **Catching up:** once the AI answers again after an outage, each run adds up to 8 of the summaries it couldn't write.
  - **Backfill:** on the Actions tab, choose **Run workflow** and tick "backfill". This adds every missing summary to days that are already published. It runs on GitHub, never on your device.
- **When something breaks:** each run writes `data/status.json` (sources, curator, summaries) and a summary on the Actions run page; the app shows it in **⚙ Settings → Daily run**. If the AI is set up but neither the curator nor any summary worked, the run still saves the day and then fails, so it turns red and GitHub emails you. The usual cause is the Gemini key: revoked, or a daily limit used up (see **Usage** in Google AI Studio).
- **Publish:** it writes `data/<date>.json`, `data/index.json`, `data/archive.json` (every paper shown, with authors, DOIs and topic tags, for the Library's search) and `data/status.json`, commits them, and redeploys Pages. Papers are never repeated.
- **Tests:** `npm test` checks the scoring, dedupe and parsing rules, topic tags and lesson matching, summary fields, citations, figure extraction, the lesson backlog and review sessions (Node's built-in test runner, no packages). The daily run runs them before picking.

## Watching and Learn

Both keep your data in **`data/me.json`**: watch rules, and which lessons you've finished. The app writes it, and the daily run reads it.

- **Connect a device (once):** open **⚙ Settings** in the app and paste a GitHub **fine-grained token**. Give it access only to this repository, with **Contents: Read and write** and nothing else.
  - The token is stored only in that browser, never in the repo.
  - Without a token, everything still works, but it stays on that device and the daily run can't see it.
- **Watching** (`scripts/watch.mjs`): new papers from the last 60 days that match your rules: a journal plus title keywords, authors or labs, or keywords in any venue.
  - It uses the free Europe PMC API, which covers journals and preprints. No AI and no tokens. It searches once a day (again only if the rules changed).
  - Edit the rules in the app with **Edit what to watch**. Open a paper to save it (Save, with the star); Watching is an inbox: **New** holds what you haven't seen or dismissed, **All** holds everything; each paper opens in the same reader as the daily papers, and says which rule it matched and why ("Nature · title has “spatial”").
- **Learn**: a research apprenticeship. Each morning, Today offers one session that teaches one scientific decision.
  - **The course** (`learn/course.json`): 12 units of 8 core lessons, each a question ("Does normalization remove biology?") with an objective, skills and short prerequisites; 84 skills in 5 areas. The pilot's 8 lessons are written; the rest arrive in batches.
  - **The morning session** (5, 12 or 20 minutes, Settings or Today): recall questions on skills that are due, a prediction, the mechanism with a diagram, checks with feedback for each choice, a worked example, a problem to finish yourself, an evidence question on today's paper (or an archived one that fits), and explaining it back. 20 minutes adds the deeper material, code, a new case and applying it to your work. Every answer is saved as you go; leaving and coming back resumes at the same step.
  - **Skills, not completion:** each skill moves Introduced → Practicing → Understood (an unseen problem solved without hints) → Retained (a different item, unaided, at least 3 days later). Reviews schedule skills, not questions: each picks a different item (unseen first, varied kinds, a transfer question now and then), interleaving areas.
  - **Journal club:** a paper-first session (predict, inspect the evidence, learn the missing idea, critique, verdict) for papers that are strong teaching cases, offered on Today at least weekly.
  - **Learn tab:** your current question, the skills you're building, practice and review, the skill map, the glossary, the Reference library (every other topic of the old syllabus, shorter, written after the core) and journal clubs.
  - **The old course:** all 199 old lessons and the added ones are mapped in `learn/manifest.json` (rewritten, merged or moved to Reference). Old links redirect; old written lessons stay readable as archived versions; your old progress and notes are kept as history.
  - **Private:** learning progress, answers, explanations, research checks and notes stay in the browser (backed up from Settings), never in the public `data/me.json`.
  - **Writing it** (`scripts/lessons.mjs`, `.github/workflows/lessons.yml`): hand-made briefs and a fixed source list (`learn/briefs/`, `learn/sources.json`); per lesson a draft, the practice items, a scientific critique and a repair (Flash-Lite first, one request each, resumable from `data/lessons/work/`). Only lessons that pass the schema validator and a recomputation of every worked number are published; real-data tables are checked against `data/datasets/`, and code blocks are run against small fixtures (`scripts/check_code.py`). Every Gemini request is counted in `data/ledger/` with the daily run's. The data behind the lessons (PBMC 3k and seeded simulations) is built by `scripts/datasets/build.py` on Actions, with its provenance.

### On demand: write it now

- **What:** on a lesson that isn't written yet, tap **Write this lesson now**. On a Watching paper, tap **AI summary from the full text**.
- **How it works:**
  - The app asks GitHub to run `.github/workflows/ondemand.yml`, using the token from ⚙ Settings. That token needs **Contents: Read and write**, nothing else.
  - The job writes the file (`data/learn/<id>.json` or `data/summaries/<key>.json`) with the Gemini key from the repo secrets.
  - The app reads the new file straight from the repo, so it doesn't wait for the site to redeploy.
- **Wait:** usually about 2 minutes. If writing fails (for example, the AI doesn't answer), the job says so in the file the app is waiting for, so the app shows the reason and a **Try again** button instead of waiting.
- **Results are kept,** so each one costs tokens only once and shows on every device.
- **Summaries come only from free full text.** Paywalled papers get "No free full text" and use no tokens.
- **More lessons:** each unit in a track's lesson list has **+ Add 3 more advanced lessons**.
  - The model sees every lesson already in that unit and writes outlines for 3 that go deeper. They're saved in `data/learn/extras.json` and appear at the end of the unit, marked "added".
  - Each one is then written like any other lesson: on demand, or by the daily run when you reach it.
  - These runs are queued one at a time.

## Run it locally

```sh
npm test                                         # scoring, dedupe, parsing, topics, citations, figures, review and text tests
node scripts/fetch-papers.mjs --dry-run          # show today's pick without saving
node scripts/fetch-papers.mjs --date 2026-10-15  # pick for a past day that has no paper
node scripts/fetch-papers.mjs --reindex          # rebuild data/index.json and data/archive.json
node scripts/fetch-papers.mjs --enrich 10        # bring up to 10 older papers up to date (key figures work without a key)
node scripts/watch.mjs --dry-run                 # what the watch rules would find
node scripts/lessons.mjs --kind core --dry-run   # which lessons would be written next
node scripts/lessons.mjs --print-prompt u04-04   # read a lesson's draft prompt
```

The web app (`index.html`, `app.js`, `style.css`) has no build step. Its only outside requests are key-figure images, loaded from bioRxiv, medRxiv, arXiv or PubMed Central without a referrer.

- **Reading a paper:** the takeaway, the strongest result and its caveat come first, then **Read the paper**, **Save**, **Mark read** and **Add takeaway**. Without an AI summary, the authors' abstract is shown at once, with a quiet note on why. The reading time is for the summary or the abstract, never the whole paper. Opening a paper isn't the same as reading it: the Library's History shows what you opened, what's in progress and what you marked read, and a paper you left halfway offers **Continue where you left off**. **Back** returns to the same list, search and scroll position.
- **Notes:** a one-line takeaway per paper, and highlights: select a passage in a summary, abstract or lesson and tap **Highlight**.
- **Library** (was Archive; old links still work): **Saved**, **History** and **All papers**, one search over titles, authors, journals, topics, DOIs, lesson titles and your notes, and filters that combine (picks only, AI summary, key figure, classic, not opened, with notes). **This week** is a recap: papers read, your takeaways, recurring topics, lessons finished, and picks you haven't opened. No streaks.
- **Citations:** **Copy citation**, or download **BibTeX** or **RIS** for one paper (under Share, cite and listen), or for everything in Saved at once.
- **Share:** Share sends the title, the takeaway, a link to the paper's page in the app and the paper's DOI. Where sharing isn't available, **Copy link** copies the same.
- **Your data stays in your browser:** saved papers, reading history, notes, highlights and review questions are never published. **⚙ Settings → Data and backup** exports them to a file and restores (merges) them on another device. `data/me.json` (watch rules and lesson progress, only with a GitHub connection) is public.
- **Offline:** the app's files open from the cache at once and update in the background; papers and lessons come from the network, or from the cache after 3 seconds.
- **Updates:** the app checks for a new version when it opens and each time you switch back to it, then reloads into it. If you're partway through a quiz or typing a note, it waits and shows **Update ready** instead. Bump `SHELL` in `sw.js` with every change to the app's files, because that's how the app notices a new version.

**Listen** reads either the **AI summary** or the **abstract** aloud with your device's built-in voice. It's free and works offline, and nothing runs unless you tap it. An AI voice would need the API key inside this public web page, where anyone could take it.
