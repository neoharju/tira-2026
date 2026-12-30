#!/usr/bin/env python3
"""Scan course chapters, capstone report, and benchmarks for unfilled placeholders.

    python3 _scripts/check-placeholders.py [--strict] [-v] [PATH ...]

Scans `_material_*/*.md`, `cpp/week40/report-example.md`, and `cpp/week*/bench*.cpp`
for unfilled `…<!--?...-->` / `<!--?...-->` calibration placeholders and
`// provisional` benchmark goal markers. Prints a concise summary table and exits
0 by default; pass `--strict` to exit 1 when any placeholders remain (for gating
publication once hardware calibration completes).
"""
import argparse
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
ELLIPSIS_PLACEHOLDER = re.compile(r"…<!--\?.*?-->")
ANY_PLACEHOLDER = re.compile(r"<!--\?.*?-->")
PROVISIONAL_COMMENT = re.compile(r"//\s*provisional\b", re.IGNORECASE)


def default_targets(root: Path) -> list[Path]:
    targets: list[Path] = []
    targets.extend(sorted(root.glob("_material_*/*.md")))
    report = root / "cpp" / "week40" / "report-example.md"
    if report.is_file():
        targets.append(report)
    targets.extend(sorted(root.glob("cpp/week*/bench*.cpp")))
    targets.extend(sorted(root.glob("cpp/week40/*/workload.cpp")))
    return targets


def scan_file(path: Path) -> tuple[int, int, int, list[tuple[int, str]]]:
    ellipsis_count = 0
    annotated_count = 0
    provisional_count = 0
    hits: list[tuple[int, str]] = []
    is_cpp = path.suffix in {".cpp", ".hpp", ".cu", ".cuh"}

    for lineno, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), start=1):
        ell = len(ELLIPSIS_PLACEHOLDER.findall(line))
        total_tags = len(ANY_PLACEHOLDER.findall(line))
        ann = total_tags - ell
        prov = 1 if is_cpp and PROVISIONAL_COMMENT.search(line) else 0
        if ell or ann or prov:
            ellipsis_count += ell
            annotated_count += ann
            provisional_count += prov
            hits.append((lineno, line.strip()))
    return ellipsis_count, annotated_count, provisional_count, hits


def display_path(path: Path, root: Path) -> str:
    try:
        return str(path.resolve().relative_to(root))
    except ValueError:
        return str(path)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--strict", action="store_true", help="exit 1 if any unfilled placeholders or provisional goals remain")
    parser.add_argument("-v", "--verbose", action="store_true", help="print each matching line")
    parser.add_argument("paths", nargs="*", help="optional files to scan instead of the default course set")
    args = parser.parse_args()

    targets = [Path(p) for p in args.paths] if args.paths else default_targets(REPO_ROOT)
    rows: list[tuple[str, int, int, int]] = []
    all_hits: list[tuple[str, int, str]] = []
    tot_ell = tot_ann = tot_prov = 0

    for path in targets:
        if not path.is_file():
            print(f"warning: skipping missing file {path}", file=sys.stderr)
            continue
        ell, ann, prov, hits = scan_file(path)
        if ell or ann or prov:
            rel = display_path(path, REPO_ROOT)
            rows.append((rel, ell, ann, prov))
            tot_ell += ell
            tot_ann += ann
            tot_prov += prov
            if args.verbose:
                for lineno, snippet in hits:
                    all_hits.append((rel, lineno, snippet))

    if rows:
        width = max(len("file"), max(len(r[0]) for r in rows))
        print(f"{'file':<{width}}  {'…<!--?-->':>10}  {'<!--?-->':>9}  {'// provisional':>14}")
        print(f"{'-' * width}  {'-' * 10}  {'-' * 9}  {'-' * 14}")
        for rel, ell, ann, prov in rows:
            print(f"{rel:<{width}}  {ell:>10}  {ann:>9}  {prov:>14}")
        print(f"{'-' * width}  {'-' * 10}  {'-' * 9}  {'-' * 14}")
        print(f"{'TOTAL':<{width}}  {tot_ell:>10}  {tot_ann:>9}  {tot_prov:>14}")
    else:
        print("No unfilled placeholders or provisional markers found.")

    if args.verbose and all_hits:
        print()
        for rel, lineno, snippet in all_hits:
            print(f"{rel}:{lineno}: {snippet}")

    total = tot_ell + tot_ann + tot_prov
    if args.strict and total > 0:
        print(f"\nstrict check failed: {total} placeholder/provisional marker(s) across {len(rows)} file(s)", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
