# Design

One app, three visual worlds, each used where it fits. They share the same tokens, type, spacing, controls, tab bar and motion, so moving between pages feels like one product.

| World | Where | Idea |
|---|---|---|
| **Issue** | Today's cover, any day's cover, the Library | Every morning is a new issue of a journal: a full-colour cover in the weekday's ink, with an issue number. The Library lists back issues as small covers. |
| **Figure** | The paper reader (summary, evidence, key figure, abstract), "Also worth a look", Watching papers, Settings → Daily run | The page is set like a scientific figure. The summary's parts are lettered panels (a, b, c…) with an axis bracket. A paper's key figure sits under a figure rule with its caption and credit. The day's candidates appear as a viridis strip plot. Watching rules are coloured like a plot legend. The sources are a bar chart. |
| **Stain** | Learn, a lesson, the Notebook, Continue on Today, and Understand this paper | Learning wears eosin and hematoxylin: the Continue line is an eosin wash, a lesson's landmark experiment sits on a hematoxylin wash, progress and read marks are hematoxylin, and the "What this means for models" section opens under a 2px ink rule. A lesson reads like a chapter: Literata at 18px, section headings in Bricolage. |

The specimens are drawn per lesson from a seed and are decorative. Lesson diagrams are never decorative: they are hand-made templates (tappable flow, bars, tables) filled with validated data, or plots of real data from `data/datasets/` with a provenance line and a data table. The strip plot's x is the real rank and its count is the real number of candidates; the y position is jitter.

## Themes

`<html data-theme="light|dark">` is set by `js/theme-boot.js`, a plain script in `<head>`, before the first paint, so the page never flashes the wrong theme.

- **Settings → Appearance** offers Automatic, Light or Dark. The choice is saved in this browser as `potd.theme`.
- **Automatic** follows the system setting and updates live when it changes.
- The `theme-color` meta tag follows the theme.

Each section sets `--accent` (see the `body[data-section]` rules in `style.css`):

| Section | `--accent` |
|---|---|
| Today, a day's cover, Library | `--day`: the weekday's ink, tuned for text on the ground |
| Also worth a look, Watching (and its papers), Settings | `--teal` (Figure) |
| Learn, Notebook | `--eosin-text` (Stain) |

### Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | `#ffffff` | `#111215` | page |
| `--ground-2` | `#f3f3f5` | `#1c1d21` | chips, tracks, sunken areas |
| `--surface` | `#ffffff` | `#1a1b1f` | cards and buttons |
| `--ink` / `--ink-2` / `--ink-3` | `#16171b` / `#50535c` / `#6b6e77` | `#ececef` / `#a7a9b0` / `#8b8e96` | text (all ≥ 4.5:1) |
| `--rule` / `--line` / `--edge` | `#e5e6ea` / `#d6d8dd` / `#8e919a` | `#27282d` / `#34363c` / `#6e717a` | dividers / control rings / input borders (≥ 3:1) |
| `--teal` | `#0f766e` | `#45c4b0` | Figure accent |
| `--eosin` / `--eosin-text` / `--eosin-wash` | `#b9335f` / `#9e2650` / `#f8e1ea` | `#c43d6e` / `#f59bbb` / `#35192a` | Stain accent |
| `--hema` / `--hema-wash` | `#2f3a86` / `#e3e7f6` | `#a3adf2` / `#252a4c` | Stain progress, done marks, Key ideas |
| `--frost-bio` / `--frost-ml` / `--frost-review` | `#f2c3d4` / `#c5d8ef` / `#f1e2a2` | slightly dimmer | slide labels (dark ink text in both themes) |
| `--good` / `--bad` | `#1d7a48` / `#b42318` | `#5cc08a` / `#f0766a` | quiz right and wrong |

### Weekday inks (Issue)

Defined in `js/look.js`.

| Day | Cover | Text on light | Text on dark |
|---|---|---|---|
| Sun | lagoon `#1F6F94` | `#1F6F94` | `#7FC4E8` |
| Mon | pine `#165E52` | `#165E52` | `#5FC4B0` |
| Tue | mulberry `#74294B` | `#74294B` | `#E89BBE` |
| Wed | cobalt `#2343B5` | `#2343B5` | `#9DAEFF` |
| Thu | saffron `#E2A72E` (ink text on the cover) | `#8A5F00` | `#E2A72E` |
| Fri | graphite `#232429` | `#232429` | `#C9CBD1` |
| Sat | moss `#4F7A2B` | `#436826` | `#9CCB6E` |

- White on every cover is ≥ 5:1; ink on saffron is 8.3:1.
- The issue number is the day's position among all days with a paper. The first day (2026-10-12) is No. 1.

## Components

All new parts are built from the tokens above and work in both themes. The paper reader (`js/reader.js`) is the same for every paper, from Today, any day, the Library or Watching.

| Component | Where | Notes |
|---|---|---|
| Source line (`.src-line`) | First line of the reader | "AI summary · from the bioRxiv full text · 3 min read", or "Authors' abstract · 2 min read" with a quiet reason in `--ink-3`. Reading time is for the summary or the abstract, never the paper. |
| Reader order | Paper pages | One flowing article: Takeaway (panel a) → Strongest evidence with its main limitation (panel b), or the abstract at once when there's no summary → actions (Read the paper, Save, Listen, Idea) → the summary in order (question, what they did, what they found, why it matters) → key figure → Understand this paper → folds (The evidence in detail with a critical question, Authors' abstract) → topics → Your notes → Finished? row → Share and cite → more papers. |
| Fold (`details.fold`) | Full summary, Abstract, tools, How this paper was picked, Connect GitHub | A 52px row between rules, "Show"/"Hide" in the accent. |
| Evidence (`.evidence dl`) | Reader | Two columns (label in display 13.5px, value in Literata); stacked under 520px. |
| Key figure (`.key-figure`) | Reader | Under a 1.5px ink rule. The image is a button that opens a full-screen `dialog.zoom` (fit or actual size, pinch to zoom). Caption folds; credit and licence in 12.5px `--ink-3`. A figure that can't be shown is a link in a `--ground-2` box. |
| Understand this paper (`.card.understand`) | Reader | Stain card: each concept in bold with a plain definition, then its lesson as a hook row with its label and "ready" or "not written yet". |
| Your notes (`.notes`) | Reader, lessons | A one-line takeaway field and the highlights list (quotes with a 3px accent bar). Highlighted text is `mark.hl` (accent at 22%). The floating Highlight pill (`.hl-btn`) appears above the tab bar while text is selected. |
| Finished row (`.done-row`) | End of a paper | "Finished with this paper?" and the Mark read toggle. |
| Toast (`.toast`) | Anywhere | Ink pill above the tab bar, rises 12px and fades; also read to screen readers. |
| Wide segmented control (`.segmented.wide`) | Learn (Biology · AI), Library (Saved · All papers · Watching), Notebook (Ideas · Notes & highlights) | Full width, equal segments, so nothing scrolls sideways. Library's segments are links (`aria-current`). |
| Filter chips (`.chips.facets`) | Library | Toggle chips that combine and wrap. |
| Inbox row (`.item.watch`) | Watching | The paper opens in the reader; Save (star) and Dismiss (×) are 44px icon buttons on the row; dismissed rows fade. |
| Today paper (`.today-paper`) | Today | The day's paper first: kicker, title, takeaway, one line on why it matters, then Read summary (with minutes), Listen and Save. |
| Continue (`.continue`) | Today, Learn, end of a lesson | One eosin-wash row: "Continue Biology", the lesson title, its unit and minutes. Only one per screen. |
| Parts and chapters (`.part`, `.branch`, `.tree`, `.node`) | Learn, end of a lesson | Read from top to bottom like a book. A part is a heading on an ink rule; a chapter is a fold: mono number, title, one line on what it's about, counts, a thin hematoxylin bar for read lessons. Inside, lessons in reading order; a side step is indented 18px under the lesson it goes deeper into, with a guide line. The dot is an eosin ring when ready, a filled hematoxylin tick when read, dashed when planned. |
| Chapter (`.chapter`, `.sec-h`, `.experiment`, `.chap-models`, `.tool`, `.idea`) | A lesson | Hook as a large lede; sections with Bricolage headings; the landmark experiment as a hematoxylin-wash figure (Question, What they did, What they saw, Why it matters); questions inside the text; the models section under an ink rule with tool cards ("Where it breaks" in `--bad`); idea seeds as outlined cards with Save to Notebook. |
| Listen panel (`.listen-panel`, `.player`) | Reader | Summary / Full paper / Abstract; a player with position bar, back and ahead 5 sentences, play/pause (a filled circle), speed and stop. Full paper says whose text and which licence, or why it isn't available. |
| Feedback (`.fb`) | End of a lesson | An outlined card: two wide segmented controls (the writing, the level), a "Something looks wrong" toggle in `--bad`, an optional note, and one status line that says whether it is kept or sent. Send appears only when something is filled in and GitHub is connected. |
| Notebook (`.nb-new`, `.idea-row`, `.idea-edit`) | Notebook | A capture box at the top; ideas as reading-face text that opens in place into the three research questions and tags. |
| Teaching blocks (`.block`, `.wstep`, `.q`) | Methods notes, archived reference topics | The December 2026 format, kept for its lessons: status labels, worked and faded examples, code drawers that show only code that ran. |

## Type

All three faces are self-hosted from `fonts/`: OFL, latin subset, woff2, `font-display: swap`. Bricolage and Literata roman are preloaded, and all four files are precached by the service worker.

| Face | File | Size | Role |
|---|---|---|---|
| Bricolage Grotesque (variable: optical size and weight 400–800) | `bricolage.woff2` | 70 KB | Display and UI: the cover logotype, titles, buttons, labels |
| Literata (variable: optical size and weight 400–700) | `literata.woff2`, `literata-italic.woff2` | 79 KB + 80 KB | Reading: TL;DR, summaries, abstracts, lessons, quiz explanations |
| Atkinson Hyperlegible Mono | `atkinson-mono.woff2` | 17 KB | Slide labels, counts, figure axis labels (data only) |

Math in lessons, quizzes, summaries and abstracts (`$…$` inline, `$$…$$` on its own line) is set with KaTeX, self-hosted from `vendor/katex/` and precached. It takes the colour of the text around it and is scaled to 1.1em so its x-height meets the reading face's. Display math scrolls sideways on a narrow screen. A short formula stays on one line with the punctuation touching it. `Code` styling is only for code, gene names and identifiers.

Type scale:

| Element | Setting |
|---|---|
| Cover logotype | 64–92px, weight 800 |
| Large title | 34px, weight 800 |
| Paper or lesson title | 25–32px, weight 700 |
| Section heading | 18px, weight 700 |
| Reading text | 17–18.5px at line height 1.55–1.65 |
| Meta | 13.5px |

Tracking never goes below −0.04em.

## Space and shape

- Spacing: `--s1`…`--s8` = 4, 8, 12, 16, 20, 24, 32, 40px.
- Radii: 8 / 12 (controls) / 16 (cards) / 28 (the cover). Pills are used for chips and the segmented control.
- Elevation is declared once: either a ring (`inset 0 0 0 1px`) or the soft `--shadow`.
- Touch targets are at least 44px.
- The tab bar is one full-width bar with the iOS material (a blur behind it). Icons are outlined at rest and filled when active.

## Motion

Motion uses transform, opacity and clip-path only, with ease-out `cubic-bezier(.23, 1, .32, 1)`.

| What | Motion |
|---|---|
| Every page | Rises into place on navigation: 8px and fade, 320ms. Back returns to the same scroll position. |
| Toast | Rises 12px and fades in, 320ms |
| The cover | The issue numeral rises in, 700ms, once per cover |
| The strip plot | Plots from left to right (clip-path, 900ms), once |
| Buttons | Press to 0.97 |
| Quiz options | Press to 0.985; right and wrong colours fade in over 160ms |
| Learn tray | The current slide is raised |

With `prefers-reduced-motion`, everything becomes a short fade and nothing moves.

## Icons

- `icons/icon.svg` and the PNGs are a small cover: cobalt, the Bricolage "P", and the issue rules.
- `icon-maskable-*.png` keep the drawing inside the safe zone.
- UI icons are drawn in `js/art.js` (one stroke weight, `currentColor`). The tab bar icons are inline in `index.html`.
