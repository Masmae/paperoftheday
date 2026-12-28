# Design

One app, three visual worlds, each used where it fits. They share the same tokens, type, spacing, controls, tab bar and motion, so moving between pages feels like one product.

| World | Where | Idea |
|---|---|---|
| **Issue** | Today's cover, any day's cover, the Archive | Every morning is a new issue of a journal: a full-colour cover in the weekday's ink, with an issue number. The Archive lists back issues as small covers. |
| **Figure** | Reading a paper (summary, abstract, matched terms), "Also worth a look", Watching, Settings → Daily run | The page is set like a scientific figure. The summary's parts are lettered panels (a, b, c…) with an axis bracket. The day's candidates appear as a viridis strip plot. Watching rules are coloured like a plot legend. The sources are a bar chart. |
| **Stain** | Learn: tracks, lessons, quizzes, review, and the Learn card on Today | Lessons are teaching slides. Each track is a slide with a frosted label (Biology pink, AI/ML blue) and a stained specimen (H&E, or hematoxylin only). A lesson's header is its slide label plus the unit's tray of slides; done slides are checked and the current one is raised. |

The specimens are drawn per track from a seed and are decorative. The strip plot's x is the real rank and its count is the real number of candidates; the y position is jitter.

## Themes

`<html data-theme="light|dark">` is set by `js/theme-boot.js`, a plain script in `<head>`, before the first paint, so the page never flashes the wrong theme.

- **Settings → Appearance** offers Automatic, Light or Dark. The choice is saved in this browser as `potd.theme`.
- **Automatic** follows the system setting and updates live when it changes.
- The `theme-color` meta tag follows the theme.

Each section sets `--accent` (see the `body[data-section]` rules in `style.css`):

| Section | `--accent` |
|---|---|
| Today, a day's cover, Archive | `--day`: the weekday's ink, tuned for text on the ground |
| Also worth a look, Watching, Settings | `--teal` (Figure) |
| Learn | `--eosin-text` (Stain) |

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

## Type

All three faces are self-hosted from `fonts/`: OFL, latin subset, woff2, `font-display: swap`. Bricolage and Literata roman are preloaded, and all four files are precached by the service worker.

| Face | File | Size | Role |
|---|---|---|---|
| Bricolage Grotesque (variable: optical size and weight 400–800) | `bricolage.woff2` | 70 KB | Display and UI: the cover logotype, titles, buttons, labels |
| Literata (variable: optical size and weight 400–700) | `literata.woff2`, `literata-italic.woff2` | 79 KB + 80 KB | Reading: TL;DR, summaries, abstracts, lessons, quiz explanations |
| Atkinson Hyperlegible Mono | `atkinson-mono.woff2` | 17 KB | Slide labels, counts, figure axis labels (data only) |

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
| Every page | Rises into place on navigation: 8px and fade, 320ms |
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
