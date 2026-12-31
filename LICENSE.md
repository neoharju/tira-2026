# Licenses

Copyright © 2026 Niklas E. O. Harju ([neoharju](https://github.com/neoharju)) for everything that isn't listed under [What isn't covered](#what-isnt-covered).

The course has two licenses. Which one applies depends on the file:

| What | Files | License |
| --- | --- | --- |
| **Text**: the English chapters with their code examples, the English pages, and the glossary | `_material_1` to `_material_7`, `pages`, `index.md`, `_data/glossary.yml`, `_data/course_map.yml`, `_data/schedule.yml`, `README.md`, `CORRECTIONS.md` | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| **Artwork and figures**: scenes, figures and icons, together with the scripts, shaders and styles that draw them | `assets/scenes`, `assets/js` (except `ahead.js`, `boot.js` and `site.js`), `assets/css/viz.css`, `assets/img/favicon.svg`, `_includes/icons.html` | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| **Source code**: tasks, tests, benchmarks and grader, the site, and all tools | `cpp` and every other file | [GNU AGPL 3.0](https://www.gnu.org/licenses/agpl-3.0.html), only this version |

The full texts are in [`LICENSES`](LICENSES), and [`REUSE.toml`](REUSE.toml) says the same as this table in a form that programs can read. If the two differ, `REUSE.toml` is right.

## What this means

This is only a summary. The texts of the licenses decide.

- **Text, artwork and figures.** You may copy, change and share them, but not for commercial purposes. If you share a changed version, it needs the same license, and you must say what you've changed.
- **Source code.** You may use, change and share it. If you pass on a changed version, or let others use it over a network, you must give them its complete source code under the AGPL. A closed version isn't allowed. The AGPL doesn't forbid commercial use.

If you'd like to do something that these licenses don't allow, please ask.

## Attribution

Whichever part you use, please name both authors. For example:

> From *Data Structures and Algorithms (unofficial)* by Niklas E. O. Harju, <https://github.com/neoharju/tira-2026>, licensed under CC BY-NC-SA 4.0. Based on the course *Tietorakenteet ja algoritmit* by Antti Laaksonen, <https://tira.mooc.fi/kevat-2026/>. Changes: …

For source code, write "GNU AGPL 3.0" instead.

- For the text, artwork and figures, Antti Laaksonen is designated to receive attribution next to the author (section 3(a)(1)(A)(i) of CC BY-NC-SA 4.0).
- For the source code, this is an additional term under section 7(b) of the AGPL: copies and changed versions must keep the names of both authors and the addresses of both courses in their source, and in the Appropriate Legal Notices if they have a user interface.

Naming the authors must not suggest that they support you or your version.

## Site and figures together

The scripts of the site load the figures. As an additional permission under section 7 of the AGPL, you may combine the source code of this course with its text, artwork and figures and share the result. The AGPL then applies to the source code, and CC BY-NC-SA 4.0 continues to apply to the rest.

## What isn't covered

- **The original course.** The Finnish chapters and pages (`_osa_1`, `_osa_2`, `fi`), the pictures in `img`, `informaatiostruktuurit.pdf`, `404.md` and `Gemfile` come from the course of Antti Laaksonen. They are here with his permission, and the licenses above don't apply to them. Please ask him if you want to use them.
- **Parts I and II.** These chapters follow his course, and some of their short Python examples are his. The license above covers only what was added here.
- **The logo of the University of Helsinki** (`assets/img/hy_logo.svg`, `assets/img/hy_logo_neg.svg`) belongs to the university.
- **Third-party vendored assets:** **KaTeX** (`assets/katex`, by Khan Academy) is licensed under the [MIT License](assets/katex/LICENSE) (also mirrored in [`LICENSES/LicenseRef-KaTeX-MIT.txt`](LICENSES/LicenseRef-KaTeX-MIT.txt) for `REUSE.toml`), and the **Geist** fonts (`assets/fonts`) are licensed under the [SIL Open Font License 1.1](assets/fonts/OFL-Geist.txt). None of the course code is MIT-licensed.

## Contributions

If you send a change to this repository, you agree that it may be shared under the license of the files that it changes. You keep the copyright of your work.
