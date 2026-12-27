#!/usr/bin/env python3
"""Writes _data/assets.yml and keeps ?v=<hash> cache-busters synchronized for
every stylesheet, script, KaTeX asset, Web Worker URL, and importScripts() call.
It also lists the files that each worker imports, and it keeps the hash of the
speculation rule in _includes/head.html up to date.
A scene in assets/scenes has one hash for all of its files and for the shared
files of the scenes, because its worker gives its own version to each file that
it imports.

    python3 _scripts/asset-data.py          # Update worker/import URLs and _data/assets.yml.
    python3 _scripts/asset-data.py --check  # Fail if any URL or _data/assets.yml is out of date.

Run this script after changing files in assets/js, assets/css, assets/katex, or
assets/scenes, or after adding a figure or a scene, then commit the result.
"""
import base64
import hashlib
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
js_dir = root / "assets/js"
scenes_dir = root / "assets/scenes"
katex_files = [
    root / "assets/katex/katex.min.css",
    root / "assets/katex/katex.min.js",
    root / "assets/katex/contrib/auto-render.min.js",
]

IMPORT_RE = re.compile(r'(["\'])\.\/([a-z0-9-]+\.js)(?:\?v=[A-Za-z0-9_-]+)?\1')
WORKER_URL_RE = re.compile(r'(new URL\(["\'])([a-z0-9-]+-worker\.js|\.\./katex/katex\.min\.js)(?:\?v=[A-Za-z0-9_-]+)?(["\'])')


def digest_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:10]


def rewrite_imports(text: str, hashes: dict[str, str]) -> str:
    def repl(match: re.Match[str]) -> str:
        quote, name = match.group(1), match.group(2)
        h = hashes.get(name)
        return f"{quote}./{name}?v={h}{quote}" if h else match.group(0)

    lines = []
    for line in text.splitlines(keepends=True):
        if "importScripts(" in line:
            line = IMPORT_RE.sub(repl, line)
        lines.append(line)
    return "".join(lines)


def rewrite_worker_urls(text: str, hashes: dict[str, str]) -> str:
    def repl(match: re.Match[str]) -> str:
        prefix, name, suffix = match.group(1), match.group(2), match.group(3)
        h = hashes.get(name)
        return f"{prefix}{name}?v={h}{suffix}" if h else match.group(0)

    return WORKER_URL_RE.sub(repl, text)


def worker_parts(text: str) -> str:
    """The files that a worker imports, so that a page can ask for all of them at once (assets/js/ahead.js)."""
    calls = re.findall(r"importScripts\(([^)]*)\)", text)
    return " ".join(name for call in calls for name in re.findall(r'"([^"]+\.js(?:\?[^"]*)?)"', call))


def scene_hashes() -> dict[str, str]:
    shared = sorted(scenes_dir.glob("*.js"))
    hashes = {}
    for folder in sorted(p.parent for p in scenes_dir.glob("*/worker.js")):
        digest = hashlib.sha256()
        for p in shared + sorted(folder.rglob("*.js")):
            digest.update(p.relative_to(root).as_posix().encode() + b"\0" + p.read_bytes() + b"\0")
        hashes[folder.name] = digest.hexdigest()[:10]
    # A chapter must not ask for a scene that doesn't exist.
    for p in sorted(root.glob("_*/*.md")):
        for name in re.findall(r'include scene\.html id="([^"]*)"', p.read_text()):
            if name not in hashes:
                sys.exit(f"{p.relative_to(root)} has a scene {name}, and there is no assets/scenes/{name}/worker.js")
    return hashes


def rule_hash(text: str) -> str:
    """The page head with the hash of its speculation rule in the Content-Security-Policy."""
    rule = re.search(r'<script type="speculationrules">(.*?)</script>', text, re.S)
    if not rule:
        return text
    digest = base64.b64encode(hashlib.sha256(rule.group(1).encode()).digest()).decode()
    return re.sub(r"'sha256-[^']*'", f"'sha256-{digest}'", text)


def main() -> None:
    check = "--check" in sys.argv
    head = root / "_includes/head.html"
    old_head = head.read_text()
    new_head = rule_hash(old_head)
    js_files = sorted(js_dir.glob("*.js"))
    contents = {p.name: p.read_text() for p in js_files}
    updated: dict[str, str] = {}

    # Pass 1: hash shared helper scripts and update importScripts() inside workers.
    base_hashes = {name: digest_bytes(text.encode()) for name, text in contents.items()}
    for p in js_files:
        if not p.name.endswith("-worker.js"):
            continue
        new_text = rewrite_imports(contents[p.name], base_hashes)
        if new_text != contents[p.name]:
            contents[p.name] = new_text
            updated[p.name] = new_text

    # Pass 2: hash workers (including any updated importScripts URLs) and update new URL("*-worker.js") and new URL("../katex/katex.min.js").
    worker_hashes = {name: digest_bytes(text.encode()) for name, text in contents.items() if name.endswith("-worker.js")}
    worker_hashes["../katex/katex.min.js"] = digest_bytes(katex_files[1].read_bytes())
    for p in js_files:
        if p.name.endswith("-worker.js"):
            continue
        new_text = rewrite_worker_urls(contents[p.name], worker_hashes)
        if new_text != contents[p.name]:
            contents[p.name] = new_text
            updated[p.name] = new_text

    assets = sorted(
        [*(p for d in ("assets/js", "assets/css") for p in (root / d).glob("*.*") if p.suffix in (".js", ".css")),
         *(p for p in katex_files if p.exists())]
    )

    lines = ["# Generated by _scripts/asset-data.py; do not edit by hand.", "hash:"]
    for p in assets:
        raw = contents[p.name].encode() if p.parent == js_dir and p.name in contents else p.read_bytes()
        lines.append(f"  /{p.relative_to(root).as_posix()}: {digest_bytes(raw)}")
    lines.append("viz:")
    seen: dict[str, str] = {}
    for p in sorted(js_dir.glob("viz-*.js")):
        module = p.stem.removeprefix("viz-")
        if module == "core":
            continue
        for name in re.findall(r'register\("([a-z0-9-]+)"', contents[p.name]):
            if name in seen:
                sys.exit(f"figure {name} is registered in viz-{seen[name]}.js and in {p.name}")
            seen[name] = module
    for name in sorted(seen):
        lines.append(f"  {name}: {seen[name]}")
    scenes = scene_hashes()
    lines.append("scene:")
    lines += [f"  {name}: {h}" for name, h in scenes.items()]
    lines.append("parts:")
    lines += [f"  /assets/js/{name}: {parts}" for name, text in sorted(contents.items()) if name.endswith("-worker.js") and (parts := worker_parts(text))]
    lines += [f"  {name}: {worker_parts((scenes_dir / name / 'worker.js').read_text())}" for name in scenes]
    text = "\n".join(lines) + "\n"

    target = root / "_data/assets.yml"
    if check:
        stale = [f"assets/js/{name}" for name in sorted(updated)]
        if not target.exists() or target.read_text() != text:
            stale.append("_data/assets.yml")
        if new_head != old_head:
            stale.append("_includes/head.html")
        if stale:
            sys.exit(f"asset hashes are out of date ({', '.join(stale)}): run python3 _scripts/asset-data.py and commit")
        print(f"asset hashes and _data/assets.yml are up to date ({len(assets)} assets, {len(seen)} figures, {len(scenes)} scenes)")
    else:
        for name, new_text in updated.items():
            (js_dir / name).write_text(new_text)
        target.write_text(text)
        if new_head != old_head:
            head.write_text(new_head)
        print(f"wrote {target.relative_to(root)}: {len(assets)} assets, {len(seen)} figures, {len(scenes)} scenes ({len(updated)} JS URLs updated)")


if __name__ == "__main__":
    main()
