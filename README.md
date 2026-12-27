# Tietorakenteet ja algoritmit (unofficial)

An extended, unofficial edition of the University of Helsinki course *Tietorakenteet ja algoritmit*, originally written by Antti Laaksonen ([pllk](https://github.com/pllk)) at <https://tira.mooc.fi/kevat-2026/>. This is a non-commercial fork created with Antti Laaksonen's permission. The [licenses](#licenses) say what you may do with it.

Live site: <https://neoharju.github.io/tira-2026>

## Overview

The English course spans six parts:

- **Parts I–II** cover the core topics of the original course with newly written prose, examples, and exercises in **C++23** (with an interactive toggle to view every example in **Python**).
- **Parts III–VI** extend the course into systems and performance engineering—memory hierarchy, storage engines, concurrency, SIMD, and GPU programming in CUDA.

The original Finnish Python course is included alongside it. The site has two entry points—`/` (English) and `/fi/` (Finnish)—and the `FI` / `EN` button in the top bar switches directly between corresponding pages.

The site is built with Jekyll via the `github-pages` gem (no custom plugins), so local builds match GitHub Pages. Everything is self-hosted under `assets/` (Geist fonts, KaTeX, scripts, and styles), with zero third-party network requests.

## Local preview

### Docker

```bash
docker compose up
```

Then open <http://localhost:4000/tira-2026/>. Edits to Markdown, layouts, or assets trigger automatic rebuilds and browser live-reloading. On Windows—or whenever file watching misses updates—switch to the `--force_polling` command commented in `docker-compose.yml`.

### Ruby

Requires Ruby 3.3 and Bundler:

```bash
bundle install
LC_ALL=C.UTF-8 bundle exec jekyll serve --livereload
```

A UTF-8 locale is required; without `LC_ALL=C.UTF-8`, Jekyll will fail on the first non-ASCII character.

## Deployment

The site works out of the box with classic GitHub Pages ("Deploy from a branch"). On every push and pull request, `.github/workflows/pages.yml` builds the site using the pinned `github-pages` gem versions and validates the generated output (`_data/assets.yml`, search index, and unrendered Liquid) before anything goes live. At the end it runs `node _scripts/formulas.mjs _site`, so the published pages come with their formulas and don't load KaTeX's scripts. A local preview and the classic Pages build don't have that step, and there each page makes its formulas itself.

To deploy through GitHub Actions instead of classic branch publishing:

1. Set **Settings → Pages → Source** to **GitHub Actions**.
2. Add a repository variable `DEPLOY_WITH_ACTIONS` set to `true`.

`baseurl` in `_config.yml` is set to `/tira-2026`. If hosting at a domain root, change it to `""`.

## Authoring course material

Each course part lives in its own collection directory with one Markdown file per chapter:

| Directory | Contents | Language |
| --- | --- | --- |
| `_material_1`, `_material_2` | Parts I–II (C++23 and Python) | English |
| `_material_3`, `_material_4`, `_material_5` | Parts III–V (C++23) | English |
| `_material_6` | Part VI (CUDA) | English |
| `_osa_1`, `_osa_2` | Original course (Python) | Finnish |

Chapter front matter declares the section list used by the sidebar navigation and site search:

```yaml
---
title: 18. Dijkstra at Scale
slug: week18
sections:
  - Road networks as graphs
  - Compressed sparse row
---
```

Part titles, descriptions, and default `lang` settings are configured in `_config.yml`. A part appears on the home page automatically once its collection contains at least one chapter.

Standalone pages live in `pages/` (English) and `fi/` (Finnish). Each sets its URL with `permalink`, opts into top-level navigation by setting a numeric `nav` sort order (optionally with a shorter `nav_title`), and links to its translated counterpart via `other`.

### Language & smart quotes

The `lang` front-matter defaults in `_config.yml` drive UI strings from `_data/ui.yml` and the string tables in `assets/js/site.js`, `assets/js/viz-core.js`, and `assets/js/home.js`. Because kramdown defaults to Finnish quotation marks here, English pages include this directive right after front matter:

```liquid
{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}
```

### Data files & chapter icons

| File | Purpose |
| --- | --- |
| `_data/schedule.yml` | Course dates rendered on `/schedule/` (shows a placeholder notice when empty) |
| `_data/glossary.yml` | Bilingual English/Finnish glossary rendered on `/glossary/`, tagged by week |
| `_data/course_map.yml` | Prerequisite graph on the home page showing how chapters build on earlier weeks |

After editing chapters or `_data/course_map.yml`, run `python3 _scripts/course-map.py` to check for mismatches between map references and chapter prose.

Home-page chapter icons reference `#c-<slug>` in `_includes/icons.html`. For new chapters without a dedicated icon, point `glyph:` at an existing symbol (e.g., `glyph: osa14`).

Programming exercises—starter code, test suites, and benchmarks from week 17 onward—live in `cpp/` (excluded from the Jekyll site; see `cpp/README.md`).

### Markdown & kramdown conventions

| Element | Syntax |
| --- | --- |
| Display & inline math | `$$...$$` inline or as a standalone paragraph (rendered with KaTeX) |
| Code block title | `{: .code-title }` on the line before a single-line title, directly above the fenced block |
| Program output | Unlabelled (or `console`) code fence immediately following the code block |
| Note callout | `{: .note-title }` heading paragraph followed by `<div class="note" markdown="1">…</div>` |
| Graded task | Note callout titled `Task N: name (1 point)` — collapsed by default and toggled via its title (`site.js`) |
| Memory layout table | `{: .memory }` on the line before the table |
| Row-header table | `{: .grid-head }` on the line before the table (promotes the first row to header if omitted) |
| Wrapping narrow table | `{: .fit }` on the line before the table (prevents horizontal overflow on narrow viewports) |

### Dual-language examples (Parts I–II)

Place a `cpp` fence immediately followed by a `python` fence; the site merges them into a single tabbed block. The reader's language choice persists across chapters.

For inline or block prose specific to one language:

| Scope | Syntax |
| --- | --- |
| Inline code | `` `push_back`{: .in-cpp }`append`{: .in-py } `` |
| Inline text | `<span class="in-cpp">…</span>` or `<span class="in-py">…</span>` |
| Paragraph or table | `{: .in-cpp }` or `{: .in-py }` on the preceding line |
| Program output | `{: .in-cpp }` or `{: .in-py }` on the line after the closing fence |

Whenever you edit an example, verify that both the C++ and Python versions compile, run, and match the output shown in the text:

```bash
CXX=$HOME/gcc16/bin/g++ python3 _scripts/chapter-code.py _material_1/05.md
```

Check the docstring at the top of `_scripts/chapter-code.py` for comment directives (such as examples expected to fail or produce nondeterministic output).

### Interactive figures

Embed a figure in any chapter with:

```liquid
{% include viz.html id="graph-bfs" alt="Description for screen readers." %}
{% include viz.html id="bst" mode="search" alt="…" fallback="img/bhp_2.png" %}
```

- `id` identifies the figure registered via `register("id", …)` in `assets/js/viz-*.js`; `mode` selects an optional variant handled by that registration.
- `alt` is required and supplies the accessible text description.
- `fallback` specifies a static image displayed when JavaScript is disabled.

Pages load `assets/js/viz-core.js` plus only the figure modules referenced on that page. `_data/assets.yml` maps every figure ID to its module and records content hashes for every script and stylesheet so `_includes/head.html` can cache-bust only the files that actually changed.

After adding a figure or modifying anything under `assets/js/` or `assets/css/`:

```bash
python3 _scripts/asset-data.py
```

Then commit the updated `_data/assets.yml`—CI runs `python3 _scripts/asset-data.py --check` and fails if it is stale.

If a figure is missing from `_data/assets.yml`, the page falls back to loading every module listed in that part's `viz` default in `_config.yml`:

- **Parts I–II** (shared by English and Finnish chapters): `lists`, `loops`, `hashing`, `sorting`, `classes`, `recursion`, `search`, `choices`, `tables`, `queues`, `balance`, `directed`, `weights`, `union`, `flow`
- **Part III**: `hardware`, `paths`, `speedups`, `web`, `vector`
- **Part IV**: `memory`, `pages`, `indexes`, `lsm`, `mvcc`
- **Part V**: `perf`, `simd`, `sort`, `query`, `parse`, `atomic`, `heap`, `service`
- **Part VI**: `lanes`, `scan`, `buckets`, `frontier`, `matrix`, `nearest`, `columns`, `devices`

Figure code panels syntax-highlight C++ or Python and follow the page's language switch in Parts I–II (Finnish pages always show Python). Figures execute the exact algorithms, edge orders, and loop structures from the chapters so every visualized state matches the text—keep them in sync when updating examples.

Core figure architecture:

- `assets/js/viz-core.js` — figure chrome, step playback controls (`←`/`→`, `Space`, `Home`/`End`), and synced code, output, and variable panels.
- `assets/js/viz-kit.js` — `Board` scene primitives (cells, edges, labels, curves), UI controls, charts, point clouds, and off-main-thread WebGL 2 worker stage helpers.
- `assets/js/viz-gpu.js` & `assets/js/gpu-worker.js` — shared WebGL 2 worker renderer backing standard figures. The underlying SVG stays mounted for hit-testing, print output, and automatic fallback when WebGL 2 is unavailable. Dedicated `*-worker.js` workers render bespoke 3D/GPU figures on their own `OffscreenCanvas`.
- `assets/js/ahead.js` — prepares what comes next while the browser is idle: it mounts the figures further down, fetches all files of a worker at once (`parts` in `_data/assets.yml`), starts the next two large pictures, and fetches the next chapter from 60 % of the page on. It does nothing while the page scrolls or if the reader saves data. Chrome and Edge also prerender a chapter when the pointer rests on its link (the speculation rule in `_includes/head.html`), so figures wait for `prerenderingchange`.
- `assets/js/home.js` & `assets/js/home-worker.js` — standalone interactive hero animation on the home page.

### Scenes

A scene introduces a topic with a picture in WebGL 2 that behaves like the thing it explains: a flow graph is a river, and a spanning tree appears in a falling sea. Put it directly below a heading:

```liquid
{% include scene.html id="river" %}
```

Readers who only want to review a chapter can hide all scenes with the switch at the top of the page or with the *Hide* button of any scene. The choice is remembered, and hidden scenes load nothing. So the text and the other figures have to make sense without them.

Each folder in `assets/scenes/` holds one scene:

- `meta.js` — title, accessible description, and one caption for each step, with the seconds that it stays (`hold`). `fi` has the Finnish texts. `opens: true` means that the scene has an opening and waits for the reader to arrive; `grab` tells where a handle can be dragged.
- `worker.js` — draws the scene on an `OffscreenCanvas`; the other files of the folder belong to it.

`assets/scenes/base.js` (programs, render targets, text, messages) and `assets/scenes/kit.js` (camera, shadows, meshes, film) are shared. `assets/js/viz-scenes.js` puts a scene into the frame of a figure. It loads the scene shortly before it comes into view, draws only while it's visible, and gives the GPU memory back when the reader is far away. A scene is composed for a width of 860–1280 pixels at night, and narrower pages show the same picture smaller. Browsers without WebGL 2 or `OffscreenCanvas` simply don't show the scenes.

`_data/assets.yml` also records one hash for each scene, so run `python3 _scripts/asset-data.py` after changing anything in `assets/scenes/`.

## Reader features

- **C++ / Python toggle** on every example and figure in Parts I–II.
- **Light and dark themes**, following system preference until manually overridden, styled with slate neutrals and a single blue accent (shared with [intro-to-ai](https://github.com/neoharju/intro-to-ai)).
- **Adjustable text size** (normal, large, extra large) via the `Aa` menu in the top bar without scaling the header itself.
- **Zen mode** (`Z` or the lotus button; `Esc` to exit) hides navigation, softens the background, and collapses interactive figures behind expandable toggles.
- **3D scenes** at the beginning of many topics, which one switch hides for a quick review.
- **Collapsible graded tasks**, closed by default and toggled from their titles.
- **Full-text search** via `/` or `Ctrl+K` / `⌘K`.
- **Reading ergonomics**: scroll-spy table of contents, reading progress bar, heading anchor links, and one-click code copy buttons.

## Repository layout

| Path | Description |
| --- | --- |
| `_layouts/` | Page templates: `base`, `default` (chapters & pages), `home`, `collection` (full-part view), `404` |
| `_includes/` | Top bar, navigation, header, pager, footer, search modal, SVG icon sprite, `viz.html`, `scene.html` |
| `_data/` | UI translations, schedule, glossary, course prerequisite map, generated asset manifest |
| `pages/`, `fi/` | Standalone English and Finnish pages |
| `_scripts/asset-data.py` | Generates and verifies `_data/assets.yml` (figure-to-module map, scenes, and asset hashes) |
| `_scripts/chapter-code.py` | Compiles, runs, and output-checks chapter C++, CUDA, and Python examples |
| `_scripts/course-map.py` | Validates `_data/course_map.yml` against cross-chapter references in the prose |
| `_scripts/formulas.mjs` | Makes the formulas of the built site with KaTeX, and fails if one has a mistake |
| `assets/css/main.css` | Core site theme: colors, typography, layout, code blocks, tables, zen mode, and print styles |
| `assets/css/viz.css` | Styles for interactive figures and GPU viewports |
| `assets/scenes/` | Scenes that introduce a topic, one folder each, plus their shared code |
| `assets/js/boot.js` | Early theme, zen-mode, and scene-switch bootstrap before first paint |
| `assets/js/site.js` | Navigation, TOC, search, code toggles/copying, KaTeX rendering, and glossary filtering |
| `zz-search.json` | Builds `/search.json` (prefixed with `zz-` so Jekyll renders it after all pages) |

Production builds (`JEKYLL_ENV=production`, including GitHub Pages) emit a strict self-hosted Content Security Policy blocking all external origins.

Content errata and updates from 2026 are tracked in `CORRECTIONS.md`.

## Licenses

- The text, the artwork and the figures (with the scripts that draw them) have the license [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Commercial use isn't allowed.
- The source code (`cpp`, the site and the tools) has the license [GNU AGPL 3.0](https://www.gnu.org/licenses/agpl-3.0.html). Changed versions must stay open.
- Both ask you to name Niklas E. O. Harju and Antti Laaksonen.
- The files of the original course (`_osa_1`, `_osa_2`, `fi`, `img`) are here with Antti Laaksonen's permission and have neither of these licenses.

[`LICENSE.md`](LICENSE.md) has the details, the text to use when you name the authors, and the licenses of KaTeX and the Geist fonts.
