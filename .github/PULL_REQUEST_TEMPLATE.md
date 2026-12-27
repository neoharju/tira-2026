## Summary

<!-- Briefly explain what changed and why. Use a Conventional Commit PR title (e.g. feat(week 10): ..., fix(figures): ..., ci: ...). -->

<!-- If this PR is stacked on another one, write: Stacked on #N. Issues that it closes: Closes #N. -->

### What changed

-

## Type of change

- [ ] Course material / chapters
- [ ] Interactive figures / GPU workers
- [ ] Scenes (`assets/scenes`)
- [ ] C++ tasks / tests / benchmarks / grader
- [ ] Site layout / styles / scripts
- [ ] CI / tooling / dependencies
- [ ] Docs / errata

## Verification

<!-- Check the items that apply to this PR; remove or leave unchecked anything N/A. -->

- [ ] `python3 _scripts/asset-data.py --check` passes (required after any `assets/js`, `assets/css`, `assets/scenes`, or figure change)
- [ ] `python3 _scripts/course-map.py` checked (after chapter or `_data/course_map.yml` changes)
- [ ] `CXX=$HOME/gcc16/bin/g++ python3 _scripts/chapter-code.py <chapter>` passes (after changes to code examples; Part VI also needs `CUDACXX=<path to nvcc>`)
- [ ] Interactive figures tested in dark + light themes, desktop + mobile viewports, and `?gpu=off` / print fallback
- [ ] C++ changes build cleanly with `-DTIRA_WERROR=ON` and pass relevant `debug`, `release`, and `tsan` tests
- [ ] Local Jekyll build passes (`LC_ALL=C.UTF-8 bundle exec jekyll build --strict_front_matter`)

## Licenses

- [ ] My changes may be shared under the license of the files that they change ([`LICENSE.md`](https://github.com/neoharju/tira-2026/blob/main/LICENSE.md)): CC BY-NC-SA 4.0 for text, artwork and figures, AGPL 3.0 for source code
- [ ] Everything that I didn't make myself (code, pictures, text, data) is named here with its source and license, or there is nothing like that

## Open items / follow-ups

<!-- List any provisional goals, remaining figures, or follow-up tasks (or write "None"). -->

- None

## Screenshots / benchmarks

<!-- Optional: paste before/after screenshots, profiling metrics, or benchmark output. -->
