#!/usr/bin/env python3
"""Compares _data/course_map.yml with the texts of the English chapters.

For each chapter, the script finds the earlier weeks that the text names ("week 18", "chapter 25", "last week").
It prints the needs of the map that the text does not name (this is an error), and the weeks that the text names two
times or more and that the map does not have (this is only a note: a comparison is not a need)."""
import collections
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
NAMES = re.compile(r"\b(?:weeks?|chapters?)\s+(\d+)((?:\s*(?:,|and|or|to|–)\s*\d+)*)", re.I)


def read_map():
    """The file has only the forms that are in it now, so the script does not need a YAML library."""
    needs, week, inside = collections.defaultdict(dict), None, False
    for line in (ROOT / "_data/course_map.yml").read_text(encoding="utf-8").splitlines():
        if m := re.match(r"week(\d+):", line):
            week, inside = int(m[1]), False
        elif re.match(r"  needs:", line):
            inside = True
        elif inside and (m := re.match(r"    (\d+): (.+)", line)):
            needs[week][int(m[1])] = m[2]
    return needs


def named(text, week):
    """How often the text of a chapter names each earlier week."""
    text = re.sub(r"```.*?```|\{%.*?%\}", "", text, flags=re.S)
    count = collections.Counter()
    for m in NAMES.finditer(text):
        first, rest = int(m[1]), [int(x) for x in re.findall(r"\d+", m[2])]
        span = range(first, rest[0] + 1) if rest and re.search(r"to|–", m[2]) else [first, *rest]
        count.update(w for w in span if 0 < w < week)
    count[week - 1] += len(re.findall(r"\blast (?:week|chapter)\b", text, re.I))
    return count


def main():
    needs, bad = read_map(), 0
    for path in sorted(ROOT.glob("_material_[1-6]/*.md")):
        week = int(path.stem)
        count = named(path.read_text(encoding="utf-8"), week)
        for w in sorted(needs[week]):
            if not count[w]:
                print(f"week {week}: the map says that it uses week {w}, but the text does not name week {w}")
                bad += 1
        extra = {w: c for w, c in sorted(count.items()) if c >= 2 and w not in needs[week] and w != 17}
        if extra:
            print(f"week {week}: also names " + ", ".join(f"week {w} ({c} times)" for w, c in extra.items()))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
