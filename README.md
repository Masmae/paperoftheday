# Paper of the Day

One genuinely interesting paper every morning: AI for transcriptomics and multiomics, general AI with clear uses in biology, and landmark biotech (AlphaFold-level).

**Read it:** https://masmae.github.io/paperoftheday/. On iPhone, open it in Safari, then tap Share → Add to Home Screen.

**The look:** each day is a new issue with its own cover colour (one per weekday) and an issue number, and the Archive lists the back issues. A paper's summary reads like a figure, with lettered panels, and Learn is a tray of teaching slides. Light and dark follow your device, or pick one in **⚙ Settings → Appearance**. The design system is in [DESIGN.md](DESIGN.md).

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
  - **Models:** Gemini 3.6 Flash, with 3.5 Flash and 3.5 Flash-Lite as backups. Lessons use the same order; summaries start with Flash-Lite.
  - **Usage:** about 12K tokens, one request a day.
- **AI summary:** the pick and the three "Also worth a look" papers each get their own page with a structured summary of about 300–400 words: TL;DR, background, what they did, key findings, why it matters, and limitations.
  - Summaries are written **only from the open full text**, never from the abstract alone. Sources: bioRxiv/medRxiv XML, falling back to the PDF and then to older versions; arXiv HTML, falling back to the PDF; and Europe PMC open access. PDFs are read with `pdftotext`, which the workflow installs.
  - Papers with free full text are preferred. If the curator's choice has none, the next-best paper that does is picked instead. A paper with no free full text shows no summary.
  - A paper without a summary says why: no free full text, or the AI didn't answer (it's then added later).
  - About 15K tokens per summary, so roughly 60–75K tokens and 15–20 requests a day in total, within the free tier.
  - **Catching up:** once the AI answers again after an outage, each run adds up to 8 of the summaries it couldn't write.
  - **Backfill:** on the Actions tab, choose **Run workflow** and tick "backfill". This adds every missing summary to days that are already published. It runs on GitHub, never on your device.
- **When something breaks:** each run writes `data/status.json` (sources, curator, summaries) and a summary on the Actions run page; the app shows it in **⚙ Settings → Daily run**. If the AI is set up but neither the curator nor any summary worked, the run still saves the day and then fails, so it turns red and GitHub emails you. The usual cause is the Gemini key: revoked, or a daily limit used up (see **Usage** in Google AI Studio).
- **Publish:** it writes `data/<date>.json`, `data/index.json`, `data/archive.json` (every paper shown, for the Archive) and `data/status.json`, commits them, and redeploys Pages. Papers are never repeated.
- **Tests:** `npm test` checks the scoring, dedupe and parsing rules (Node's built-in test runner, no packages). The daily run runs them before picking.

## Watching and Learn

Both keep your data in **`data/me.json`**: watch rules, and which lessons you've finished. The app writes it, and the daily run reads it.

- **Connect a device (once):** open **⚙ Settings** in the app and paste a GitHub **fine-grained token**. Give it access only to this repository, with **Contents: Read and write** and nothing else.
  - The token is stored only in that browser, never in the repo.
  - Without a token, everything still works, but it stays on that device and the daily run can't see it.
- **Watching** (`scripts/watch.mjs`): new papers from the last 60 days that match your rules: a journal plus title keywords, authors or labs, or keywords in any venue.
  - It uses the free Europe PMC API, which covers journals and preprints. No AI and no tokens. It searches once a day (again only if the rules changed).
  - Edit the rules in the app with **Edit what to watch**. Open a paper to save it (Save, with the star); saved papers are in **Archive → Saved**.
- **Learn** (`scripts/learn.mjs`): two tracks.
  - **Biology:** systematic, from the foundations up to omics technologies.
  - **AI/ML:** research level.
  - The syllabus is fixed, in `learn/curriculum.json`. Each daily run writes lessons up to 3 ahead of your progress (at most 4 per track per run, about 7K tokens each) into `data/learn/`. Each lesson has key ideas, an "In your data" section, and a 4-question quiz.
  - Finishing the quiz marks the lesson done. Questions then come back for spaced review, which is kept on each device.
  - Quiz options are shown in a new random order each time, so the position of the right answer gives nothing away. The writer is asked for options of similar length; a quiz whose right answers stand out by length is rejected, and the daily run rewrites up to 2 older ones a day.
  - **Today** shows the next lesson of each track, with its reading time, and how many reviews are due. Lessons show their reading time and a reading-progress bar, with **Skip to the quiz** at the top.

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
npm test                                         # scoring, dedupe, parsing and text tests
node scripts/fetch-papers.mjs --dry-run          # show today's pick without saving
node scripts/fetch-papers.mjs --date 2026-10-15  # pick for a past day that has no paper
node scripts/fetch-papers.mjs --reindex          # rebuild data/index.json and data/archive.json
node scripts/watch.mjs --dry-run                 # what the watch rules would find
node scripts/learn.mjs --dry-run                 # which lessons would be written next
```

The web app (`index.html`, `app.js`, `style.css`) has no build step and no external requests. Saved papers stay in your browser.

- **Archive:** every day's pick and its three runner-ups, by month, with search (title, journal, topic) and filters: Picks, All papers, AI summary, Classic, and Saved. A dot marks papers you haven't opened yet.
- **Share:** Share sends the title, the TL;DR, a link to the paper's page in the app and the paper's DOI. Where sharing isn't available, **Copy link** copies the same. **Copy citation** copies authors, year, title, journal and DOI.
- **Offline:** the app's files open from the cache at once and update in the background; papers and lessons come from the network, or from the cache after 3 seconds.

**Listen** reads either the **AI summary** or the **abstract** aloud with your device's built-in voice. It's free and works offline, and nothing runs unless you tap it. An AI voice would need the API key inside this public web page, where anyone could take it.
