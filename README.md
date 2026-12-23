# Tietorakenteet ja algoritmit (unofficial)

This file is written in ASD-STE100 Simplified Technical English (Issue 9).

This site uses the course material of *Tietorakenteet ja algoritmit*. The
original material is at <https://tira.mooc.fi/kevat-2026/>. Antti Laaksonen
<https://github.com/pllk> wrote it.

This repository is a private fork. Antti Laaksonen gave permission for the
changes. The fork is not for commercial use.

The English course has six parts. Parts I and II have the topics of the
original course, but the text, the examples and the tasks are new, and the code
is in C++23. A switch shows each example in Python. Parts III to VI continue
the course, and they teach performance optimization. Part VI is not complete.
`PLAN.md` gives the plan.

The original course is also here, in Finnish and with Python. The site has two
front pages: `/` is in English and `/fi/` is in Finnish. The button `FI` or
`EN` in the top bar opens the page in the other language.

The site is at <https://neoharju.github.io/tira-2026>.

Jekyll builds the site with the `github-pages` gem. Thus the build is the same
on GitHub Pages and on your computer. The site has no custom plugins. It loads
nothing from third-party servers: the fonts, KaTeX and all scripts are in
`assets/`.

## Local preview

### With Docker

```bash
docker compose up
```

Open <http://localhost:4000/tira-2026/>. When you change the Markdown, the
layouts or the assets, Jekyll builds the site again, and the browser loads the
page again. On Windows, or if Jekyll does not see the changes, use the
`--force_polling` command in `docker-compose.yml`.

### With Ruby

You must have Ruby 3.3 and Bundler:

```bash
bundle install
```

```bash
LC_ALL=C.UTF-8 bundle exec jekyll serve --livereload
```

The UTF-8 locale is necessary. Without it, Jekyll stops at the first
character that is not ASCII.

## Publication

The site works with the classic build of GitHub Pages ("Deploy from a
branch"). `.github/workflows/pages.yml` builds the site for each push and each
pull request, with the same gem versions, and it does a check of the output.
Thus a build that does not work stops before publication.

To publish from the workflow, not from the classic build, do these steps:

1. Set *Settings → Pages → Source* to *GitHub Actions*.
2. Add the repository variable `DEPLOY_WITH_ACTIONS` with the value `true`.

`baseurl` in `_config.yml` is `/tira-2026`. If the site is at the root of a
domain, set `baseurl` to `""`.

## How to write material

Each part of the course has a folder with one file for each chapter:

| Folder | Contents | Language |
| --- | --- | --- |
| `_material_1`, `_material_2` | Parts I–II with C++ and Python | English |
| `_material_3`, `_material_4`, `_material_5` | Parts III–V with C++ | English |
| `_material_6` | Part VI with CUDA | English |
| `_osa_1`, `_osa_2` | Parts I–II with Python: the original course | Finnish |

The front matter of a chapter lists its sections. The navigation and the
search show them:

```yaml
---
title: 18. Dijkstra at Scale
slug: week18
sections:
  - Road networks as graphs
  - Compressed sparse row
---
```

`_config.yml` gives the name, the description and the language (`lang`) of
each part. The front page shows a part as soon as its folder has chapters.

The other pages are Markdown files: the English pages are in `pages/`, and the
Finnish pages are in `fi/`. Each page has its address in `permalink`. The
navigation shows a page if its front matter has a number `nav`, and the number
gives the position. `nav_title` is a shorter title for the navigation. `other`
is the address of the same page in the other language.

`_config.yml` sets `lang` for the folders under `defaults`. The language
selects the interface strings: `_data/ui.yml`, and the tables at the top of
`assets/js/site.js`, `assets/js/viz-core.js` and `assets/js/home.js`. The
default quotation marks are Finnish. An English page must have this line after
its front matter:

```liquid
{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}
```

These files give the data of some pages:

| File | Page |
| --- | --- |
| `_data/schedule.yml` | `/schedule/`: the dates of the course. If it has no dates, the page tells this. |
| `_data/glossary.yml` | `/glossary/`: the words in English and Finnish. Each word has the week of its chapter. |
| `_data/course_map.yml` | the map of the chapters on the front page: what each chapter uses from earlier weeks |

When you change a chapter or the map, run `python3 _scripts/course-map.py`. It
compares the map with the text of the chapters, and it shows each week that
the map names and the text does not.

The icon of a chapter on the front page is `#c-<slug>` from
`_includes/icons.html`. For a new chapter, set `glyph:` to one of the icons
that exist, for example `glyph: osa14`.

`PLAN.md` gives the topics, the tasks, the tools and the infrastructure of the
course. The tasks are C++ code in `cpp/`: starting code, tests and, from week
17 on, benchmarks (see `cpp/README.md`). The `cpp/` folder is not a part of the
website.

These are the format conventions (kramdown, GFM input):

| Item | Format |
| --- | --- |
| Mathematics | `$$...$$` in a line, and as a paragraph alone (KaTeX shows it) |
| Title of a code block | `{: .code-title }` on the line before a title of one line, immediately above the code block |
| Output of a program | a fence without a language (or `console`) after the code block |
| Note box | a `{: .note-title }` paragraph and `<div class="note" markdown="1">…</div>` |
| Task with points | a note box with the title `Task N: name (1 point)`. The box is closed at the start, and its title opens it (`site.js`). |
| Table of a memory layout | `{: .memory }` on the line before the table |
| Table with the names of its rows in the first column | `{: .grid-head }` on the line before the table. If the table has no header, its first row becomes the header. |
| Table with cells that can wrap, so that it fits a narrow page | `{: .fit }` on the line before the table. (Without it, a table is as wide as its longest lines, and it scrolls.) |

### C++ and Python in one chapter

The chapters of Parts I and II show each example in the two languages. Write a
fence with `cpp`, and write the fence with `python` directly after it. The page
puts the two into one box with a switch. The reader selects the language one
time, and the page keeps it for all chapters.

If a part of the text is for only one language, use one of these formats:

| Item | Format |
| --- | --- |
| Words in code | `` `push_back`{: .in-cpp }`append`{: .in-py } `` |
| A part of a sentence | `<span class="in-cpp">…</span>` or `<span class="in-py">…</span>` |
| A paragraph or a table | `{: .in-cpp }` or `{: .in-py }` on the line before it |
| Output of a program | `{: .in-cpp }` or `{: .in-py }` on the line after the fence |

When you change an example, run this command. It compiles and runs all examples
of a chapter in the two languages, and it compares the outputs with the text:

```bash
CXX=$HOME/gcc16/bin/g++ python3 _scripts/chapter-code.py _material_1/05.md
```

The start of the script tells which notes a block can have, for example for a
program that must stop with an error.

### Interactive figures

To add a figure, use:

```liquid
{% include viz.html id="graph-bfs" alt="Description for screen readers." %}
{% include viz.html id="bst" mode="search" alt="…" fallback="img/bhp_2.png" %}
```

* `id` selects the figure. `mode` selects a variant of it. Each figure
  registers itself in `assets/js/viz-*.js` with `register("id", …)`. The start
  of each registration does the modes.
* `alt` is necessary. It is the text alternative of the figure.
* `fallback` is an image. The page shows it when JavaScript is off.

A page with figures loads `assets/js/viz-core.js` and only the figure scripts
of its figures. `_data/assets.yml` gives the script of each figure. It also
gives a short hash of each script and each stylesheet. `head.html` puts the
hash in the URL of the asset. Thus a URL changes only when its file changes,
and browsers keep the other files in their cache.

When you change a file in `assets/js` or `assets/css`, or when you add a
figure, do these steps:

1. Run this command:

   ```bash
   python3 _scripts/asset-data.py
   ```

2. Commit `_data/assets.yml`. If the file is not up to date, the Pages
   workflow fails.

If a figure is not in `_data/assets.yml`, the page loads all the figure
scripts of its part. The `viz` front matter in `_config.yml` names these
scripts:

* Parts I–II: `lists`, `loops`, `hashing`, `sorting`, `classes`, `recursion`,
  `search`, `choices`, `tables`, `queues`, `balance`, `directed`, `weights`,
  `union` and `flow` (one script for one or two chapters; the Finnish chapters
  use the same scripts);
* Part III: `hardware`, `paths`, `speedups`, `web` and `vector`;
* Part IV: `memory`, `pages`, `indexes`, `lsm` and `mvcc`;
* Part V: `perf`, `simd`, `sort`, `query`, `parse`, `atomic`, `heap` and
  `service`.

The code panels show C++ or Python with colours. The figures of Parts I and II
have the program in the two languages, and the switch of the page selects one
of them. The Finnish pages show only Python.

The figures replay the code of the course, with the same edge sequence and
the same loops. Thus the states that they show agree with the outputs in the
material. When an example in the text changes, change its figure too.

These files have the shared parts of the figures:

* `assets/js/viz-core.js`: the frame of a figure, the step player (←/→, space,
  Home/End), and the panels for the code, the output and the variables;
* `assets/js/viz-kit.js`: the `Board`, on which a figure draws cells, lines,
  texts and curves, and the controls, charts and point clouds;
* `assets/js/viz-gpu.js` and `assets/js/gpu-worker.js`: the renderer. One
  worker draws all figures of a page with WebGL 2. The SVG of the board stays
  in the page: it finds clicks, it is the picture on paper, and the page shows
  it if the browser has no WebGL 2.

The picture at the top of the front page is separate: `assets/js/home.js` has
its controls, and `assets/js/home-worker.js` does the algorithms and draws.

## Features for the reader

* A switch between C++ and Python above each example of Parts I and II.
* A light theme and a dark theme. The theme follows the system setting until
  the reader selects one. The colours are those of the
  [intro-to-ai](https://github.com/neoharju/intro-to-ai) site: slate greys and
  one blue accent colour.
* Text size: normal, large or extra large, from the `Aa` menu in the top bar.
  The text of the page becomes larger. The top bar keeps its size.
* Zen mode (`Z` or the lotus button). It hides the navigation and shows the
  text on a calm background. The interactive figures fold behind a thin line
  with an arrow. The arrow opens a figure. `Esc` stops zen mode.
* Tasks with points are closed at the start. The arrow on the title of a task
  opens it, as in intro-to-ai.
* Search: `/` or `Ctrl K` / `⌘ K`.
* A table of contents that shows the current section, a bar that shows how
  much of the page you read, links on the headings, and copy buttons on the
  code blocks.

## Structure

| Path | Contents |
| --- | --- |
| `_layouts/` | `base` (the frame of a page), `default` (a chapter or a page), `home`, `collection` (all chapters of a part on one page), `404` |
| `_includes/` | top bar, navigation, page header, pager, footer, search dialog, icon sprite, `viz.html` |
| `_data/` | interface strings, dates, glossary, map of the chapters, hashes of the assets |
| `pages/`, `fi/` | the English and the Finnish pages |
| `_scripts/asset-data.py` | makes `_data/assets.yml`: the script of each figure, and the hashes of the assets |
| `_scripts/chapter-code.py` | compiles and runs the examples of Parts I and II, and compares the outputs with the text |
| `_scripts/course-map.py` | compares the map of the chapters with their texts |
| `assets/css/main.css` | the theme: colours, typography, layout, code, tables, zen mode, print |
| `assets/css/viz.css` | the interactive figures |
| `assets/js/boot.js` | sets the theme and zen mode before the browser shows the page |
| `assets/js/site.js` | navigation, table of contents, search, code blocks, KaTeX, search field of the glossary |
| `zz-search.json` | the search index (`/search.json`). Its name makes Jekyll build it after the pages. |

In production builds (`JEKYLL_ENV=production`, as on GitHub Pages), each page
has a Content Security Policy. The policy allows only resources from the site.

`CORRECTIONS.md` lists the corrections to the content in 2026.

These are the licences of the third-party files in the repository: the Geist
fonts (SIL Open Font License, `assets/fonts/OFL-Geist.txt`) and KaTeX (MIT,
`assets/katex/LICENSE`).
