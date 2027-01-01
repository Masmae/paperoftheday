# Paper of the Day

One genuinely interesting paper every morning: AI for transcriptomics and multiomics, general AI with clear uses in biology, and landmark biotech (AlphaFold-level).

**Read it:** https://masmae.github.io/paperoftheday/. On iPhone, open it in Safari, then tap Share → Add to Home Screen.

**The look:** each day is a new issue with its own cover colour (one per weekday) and an issue number, and the Library lists the back issues. A paper's summary reads like a figure, with lettered panels, and a lesson reads like a chapter of a good textbook. Light and dark follow your device, or pick one in **⚙ Settings → Appearance**. The design system is in [DESIGN.md](DESIGN.md).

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
- **Optional, the AI curator:** add a `GEMINI_API_KEY` repository secret (Settings → Secrets and variables → Actions) with a key from [Google AI Studio](https://aistudio.google.com/apikey). Gemini Flash then reads the top 25 candidates, picks the most interesting one and writes a short "why it matters". Summaries use Flash-Lite first, the cheapest model.
  - **Cost guard:** the key is treated as paid. Every call is priced from its tokens (`scripts/lib/ledger.mjs`, prices per model; an unknown model is priced as Gemini 4 Carbon) and recorded in `data/ledger/`. Before each call, its worst case (the prompt plus all of `max_tokens`) is checked against the month's budget, the `AI_MONTHLY_BUDGET_USD` repository variable (default $8; the month is UTC and starts again on the 1st), and the call is refused if it could exceed it. $3 of it is kept for the daily paper (curator and summaries); lessons may use only the rest. The spend shows in each run's summary and in ⚙ Settings → Daily run.
  - **Free-tier key (optional):** a `GEMINI_FREE_KEY` secret from a free-tier project. Flash, Flash-Lite, Helium and Hydrogen calls then go through it first, at no cost; the paid key is used only when it fails, under the guard. Carbon and Neon always use the paid key.
  - **How it judges:** it scores each candidate on novelty, generality, rigor, relevance and impact.
  - **Models:** Gemini 3.6 Flash, with 3.5 Flash-Lite as a backup. Summaries and lessons start with Flash-Lite.
  - **Usage:** about 12K tokens, one request a day.
- **AI summary:** the pick and the three "Also worth a look" papers each get their own page with a structured summary of about 400–550 words: the takeaway, the strongest result, background, what they did, key findings, why it matters and limitations, plus the evidence (data and scale, what it was compared with, validation, the main metric, what it means in practice, and the biggest limitation, citing figures or tables where the paper does), one or two concepts to explain, and which figure shows the main result. All of it comes from the same single request per paper.
  - **Topics and lessons, no AI:** each paper's topic tags (biology, data, method) and the core lessons that explain it come from a fixed vocabulary in `js/topics.js`, matched against the paper and against `learn/course.json`.
  - **Key figure (pilot):** taken only from structured full text that names each figure's image and caption: bioRxiv/medRxiv XML, Europe PMC open access, or arXiv HTML. Each keeps its label, caption, source and licence. Openly licensed figures (Creative Commons) are shown with their credit; anything else is linked, not shown. PDFs are never cropped and figures are never generated.
  - **Bringing older papers up to date:** each run updates up to 10 older papers a day (newest first, last 60 days) with the new summary fields and a key figure, one Flash-Lite request each; it carries on where it stopped. To run it by hand, choose **Run workflow** and tick "enrich", or `node scripts/fetch-papers.mjs --enrich 10`.
  - **Authors:** full author lists are kept (older papers have the first 12), so citations are complete.
  - Summaries are written **only from the open full text**, never from the abstract alone. Sources: bioRxiv/medRxiv XML, falling back to the PDF and then to older versions; arXiv HTML, falling back to the PDF; and Europe PMC open access. PDFs are read with `pdftotext`, which the workflow installs.
  - Papers with free full text are preferred. If the curator's choice has none, the next-best paper that does is picked instead. A paper with no free full text shows no summary.
  - A paper without a summary says why: no free full text, or the AI didn't answer (it's then added later).
  - About 15–17K tokens per summary, so roughly 15–20 requests a day for new papers, plus up to 10 for older ones.
  - **Catching up:** once the AI answers again after an outage, each run adds up to 8 of the summaries it couldn't write.
  - **Backfill:** on the Actions tab, choose **Run workflow** and tick "backfill". This adds every missing summary to days that are already published. It runs on GitHub, never on your device.
- **When something breaks:** each run writes `data/status.json` (sources, curator, summaries) and a summary on the Actions run page; the app shows it in **⚙ Settings → Daily run**. If the AI is set up but neither the curator nor any summary worked, the run still saves the day and then fails, so it turns red and GitHub emails you. The usual cause is the Gemini key: revoked, or a daily limit used up (see **Usage** in Google AI Studio).
- **Publish:** it writes `data/<date>.json`, `data/index.json`, `data/archive.json` (every paper shown, with authors, DOIs and topic tags, for the Library's search) and `data/status.json`, commits them, and redeploys Pages. Papers are never repeated.
- **Tests:** `npm test` checks the scoring, dedupe and parsing rules, topic tags and lesson matching, summary fields, citations, figure extraction, the syllabus (every original lesson kept, additions flagged), the lesson validator, migration and old-link redirects, review scheduling, backups, full-text extraction and error redaction (Node's built-in test runner, no packages). The daily run runs them before picking.

## The four tabs

**Today** (the paper first, one line to continue your syllabus, the other picks) · **Learn** · **Library** (Saved · All papers · Watching, one search) · **Notebook**.

- **Connect a device (once, optional):** open **⚙ Settings** and paste a GitHub **fine-grained token** with access only to this repository and **Contents: Read and write**. It lets the daily run see your watch rules (`data/me.json`, public) and lets you have summaries and lessons written on demand. The token stays in that browser.
- **Watching** (in Library; `scripts/watch.mjs`): new papers from the last 60 days that match your rules (a journal plus title keywords, authors or labs, keywords anywhere), from the free Europe PMC API. An inbox: **New** and **All**; each paper opens in the same reader as the daily papers and says which rule it matched.
- **Notebook:** ideas (write one, or save a lesson's idea seed with one tap), each with optional fields for *What might explain this?*, *What could distinguish the explanations?* and *Relevant papers*, plus tags; your takeaways and highlights on papers and lessons, each linked back; research checks from the December 2026 course. Search, and **Export as Markdown**.

## Learn

Your own syllabus, expanded: two tracks, **Biology** and **AI**, in `learn/curriculum.json` (the original format: tracks → units → lessons, each with a `focus`; additions are marked `added: true`).

Learn shows them as a **book** (`learn/tree.json`): parts, numbered chapters, and lessons in reading order, each after everything it builds on; an indented lesson is a side step that goes deeper. A lesson names what it builds on at the top and what comes next and builds on it at the end, and the writer is told both, so it recalls the first and leaves the second to its own lesson.

- **Biology** (150 lessons, 24 units): the original 110 lessons, plus 40 a model-builder needs: noise and bursting, binding models, condensates, mechanobiology, cell state versus type, IGA-style genetic analysis (complementation, screens, epistasis, model organisms, quantitative genetics), cancer following Weinberg (Ras/PI3K, pRb and p53, apoptosis, telomeres, multistep tumorigenesis, metastasis, tumor immunology, treatment and resistance), organism-level physiology, the microbiome, ageing, and a unit from disease genetics to medicines (pharmacology, MoA, ADMET, perturbation-based discovery, biomarkers, trials). Each unit lists the chapters it follows in *Molecular Biology of the Cell* (7th ed.), *Introduction to Genetic Analysis* (12th ed.) and *The Biology of Cancer* (3rd ed.).
- **AI** (143 lessons, 24 units): the original 89, plus theory (high-dimensional probability, random matrices, kernels, learning theory, mean-field and μP, the effective theory of deep nets, the manifold hypothesis, manifold learning, generative models on manifolds, Riemannian latent spaces, information geometry, persistent homology, representational similarity), frontier topics (mixture-of-experts, data curation, test-time compute, agents, retrieval, active learning and lab-in-the-loop design, simulation-based inference, neural ODEs, set models, graph transformers, distillation, in-context learning), **Algebraic and theoretical methods in computational biology** (after Pachter & Sturmfels, with Durbin, Felsenstein and Sullivant companions), **Probabilistic modeling and inference** (after Murphy's *Advanced Topics*: hierarchical models, EM, graphical models, Gaussian processes, MCMC, state-space and energy-based models, model checking), and **Building tools people use**.
- **A lesson is a short chapter** (8–15 minutes): an introduction; five sections, the same in every lesson of a track (AI: background and notation, formulation, theoretical analysis, empirical evidence, limitations and extensions; Biology: background, molecular mechanism, regulation and quantitative behavior, experimental evidence, biological significance and exceptions), with a key study and its logic; 2–3 questions inside the text; **Implications for modeling** (the data-generating process, assumptions a model should encode, how current tools handle it and where they break; for AI lessons, **Practical guidance**: when to use it, what it assumes, which piece to change); **Open problems**, each with the test that would show whether it works; a summary and a quiz; **Sources and reading** (verified sources by kind and the textbook chapters). Format and validator: `validateChapter` in `js/schema.js`.
- **Review** is a quiet link: a lesson's prompts come back after 1, 3, 7, 16 and 35 days, asked differently each time (`js/retrieval.js`). It never gates reading.
- **+ Add 3 advanced lessons** on any unit: three proposals are written on GitHub; you choose which to add (saved in `data/learn/extras.json`); each is written when you open it.
- **Reading list** (`learn/books.json`): the books the syllabus follows, each linked to its lessons.
- **Methods notes:** the 24 analysis lessons of the December 2026 course (`data/methods/`), linked from the lessons they go with (`learn/links.json`). Archived reference topics and the journal club stay readable; older addresses redirect; your progress, notes, highlights and review history were migrated (`js/curriculum.js`).
- **Private:** what you've read, your answers, ideas and notes stay in the browser (backed up from Settings), never in `data/me.json`.

### How lessons are written

`scripts/lessons.mjs` and `.github/workflows/lessons.yml`, in resumable stages saved in `data/lessons/work/`:

1. **Sources** (`scripts/lib/find.mjs`): a small model names a few searches; reviews (Europe PMC, for Biology) and surveys, tutorials or lecture notes (arXiv through OpenAlex, for AI) are searched, and it picks the best 2–4, after one more search for whatever the first picks leave uncovered. Only works under CC BY or CC0 whose full text can be read (`scripts/lib/evidence.mjs`; nothing fetched is stored here). With fewer than two, nothing is written.
2. **Draft:** the whole lesson, questions included, written from those texts to one writing guide (`scripts/lib/style.mjs`) and the reader's feedback so far. Then an edit: the paragraphs, sentences and terms are gone over against the same guide, with what a program found (`styleProblems`).
3. **Review** (`scripts/lib/review.mjs`): a model of another company reads the whole lesson once, next to its sources, only for correctness, and names at most 5 real errors.
4. **Revise once:** another model corrects them and anything the format check found (structure, lengths, question formats, balanced math).
5. **Published unless** the review rejected the lesson, an error isn't settled (one small request looks only at that; what is still wrong gets one more correction) or the format is still invalid; then it is held. The lesson's footer says which AI wrote it, which reviewed it, and that no person has.

**Provider** (`scripts/lib/provider.mjs`; `LESSON_PROVIDER` repository variable): `go`, OpenCode Go (GLM 5.3 writes and corrects, DeepSeek V4.1 Flash reviews, GLM 5.3 Flash finds sources, Qwen4 Max confirms; `OPENCODE_API_KEY`; a run starts no further step of a lesson that has used 1% of the month's allowance), `gemini` (Flash writes, Helium checks, inside the budget above), or, only on the owner's computer, `gpt` (GPT-6.2 Sol writes and corrects on their ChatGPT plan through the `omp` command, `scripts/lib/plans.mjs`, stopping at 80% of its limits; OpenCode Go finds the sources and reviews, and once its allowance is nearly used Claude Opus 5.6 on their Claude plan reviews, so the reviewer is never from the writer's company, and GPT finds the sources). OpenCode Go is a subscription with a fixed allowance: its usage is read from its own endpoint before requests, a run stops with a tenth of the month to spare, and if OpenCode refuses a request everything stops until the owner clears `blocked` in `data/learn/writing.json`.

**Pace and order:** Lessons are written in reading order, Biology and AI in turn, so none is written before the ones it builds on (`writingOrder` in `js/tree.js`). `scripts/lib/pace.mjs` spreads the month's remaining allowance over its remaining days. **Nothing starts by itself:** lessons are written, six at a time, when you run the Lessons workflow (Actions tab) or tap *Write this lesson now*. Its `daily` task does what a day's run would, at most `LESSONS_PER_DAY` (repository variable; unset means none).

**Feedback:** "How was this lesson?" at the end of a lesson stays on the device. Sending it is a separate tap and makes it public (`data/learn/feedback.json`): ratings steer the writer, and a lesson reported as wrong is checked again before a new one is written.

The hidden page `#/bakeoff` keeps the comparison the writer was chosen from. Provider error text is redacted (no links, ids or keys) before it is stored or shown.

### On demand: write it now

- **What:** on a lesson that isn't written yet, **Write this lesson now**; on a unit, **+ Add 3 advanced lessons**; on a Watching paper, **AI summary from the full text**.
- **How:** the app asks GitHub to run `.github/workflows/ondemand.yml` with the token from ⚙ Settings; the job writes the file with the model keys from the repo secrets, and the app reads it straight from the repo. A failure is written into the file the app waits for, so it shows the reason and **Try again**.
- **Summaries come only from free full text.**

### Listen

**Listen** on a paper reads the **Summary**, the **Full paper** or the **Abstract** with your device's voice (pause, skip back or ahead, speed). The full paper is offered only when its open full text is under a Creative Commons or public-domain licence: `scripts/fulltext.mjs` (in the daily run, no AI) saves its sections to `data/fulltext/`; figures, tables, formulas and citation markers are skipped.

## Run it locally

```sh
npm test                                         # scoring, dedupe, parsing, topics, citations, figures, review and text tests
node scripts/fetch-papers.mjs --dry-run          # show today's pick without saving
node scripts/fetch-papers.mjs --date 2026-10-15  # pick for a past day that has no paper
node scripts/fetch-papers.mjs --reindex          # rebuild data/index.json and data/archive.json
node scripts/fetch-papers.mjs --enrich 10        # bring up to 10 older papers up to date (key figures work without a key)
node scripts/watch.mjs --dry-run                 # what the watch rules would find
node scripts/lessons.mjs --dry-run              # which lessons would be written next
node scripts/lessons.mjs --reindex               # rebuild the lesson indexes
node scripts/fulltext.mjs --limit 5              # fetch open full text for Listen
```

The web app (`index.html`, `app.js`, `style.css`) has no build step. Its only outside requests are key-figure images, loaded from bioRxiv, medRxiv, arXiv or PubMed Central without a referrer.

- **Reading a paper:** one flowing article: the takeaway, the strongest evidence and its main limitation, then **Read the paper**, **Save**, **Listen** and **Idea**, then the summary in order (question, approach, findings, why it matters), the key figure, the lessons that explain it, and folds for the evidence in detail (with a critical question) and the abstract. Without an AI summary, the authors' abstract is shown at once, with a quiet note on why. The reading time is for the summary or the abstract, never the whole paper. Opening a paper isn't the same as reading it: the Library's History shows what you opened, what's in progress and what you marked read, and a paper you left halfway offers **Continue where you left off**. **Back** returns to the same list, search and scroll position.
- **Notes:** a one-line takeaway per paper, and highlights: select a passage in a summary, abstract or lesson and tap **Highlight**.
- **Library** (was Archive; old links still work): **Saved**, **All papers** and **Watching**, one search over titles, authors, journals, topics, DOIs, lesson titles and your notes, and filters that combine (History, picks only, AI summary, key figure, classic, not opened, with notes). No streaks.
- **Citations:** **Copy citation**, or download **BibTeX** or **RIS** for one paper (under Share and cite), or for everything in Saved at once.
- **Share:** Share sends the title, the takeaway, a link to the paper's page in the app and the paper's DOI. Where sharing isn't available, **Copy link** copies the same.
- **Your data stays in your browser:** saved papers, reading history, notes, highlights and review questions are never published. **⚙ Settings → Data and backup** exports them to a file and restores (merges) them on another device. `data/me.json` (watch rules, only with a GitHub connection) is public.
- **Offline:** the app's files open from the cache at once and update in the background; papers and lessons come from the network, or from the cache after 3 seconds.
- **Updates:** the app checks for a new version when it opens and each time you switch back to it, then reloads into it. If you're partway through a quiz or typing a note, it waits and shows **Update ready** instead. Bump `SHELL` in `sw.js` with every change to the app's files, because that's how the app notices a new version.

**Listen** reads either the **AI summary** or the **abstract** aloud with your device's built-in voice. It's free and works offline, and nothing runs unless you tap it. An AI voice would need the API key inside this public web page, where anyone could take it.
