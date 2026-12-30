#!/usr/bin/env python3
"""Static PTX / SASS contract verifier for Part VII GPU kernels (Weeks 54-57).

Checks compiled .cubin / .ptx / object files using `cuobjdump`:
  - Optionally forbids local-memory register spills (`STL` / `LDL` in SASS).
  - Verifies that required instruction mnemonics appear in the disassembled SASS or PTX
    (e.g. `UTCOMMA`, `TCGEN05`, `TMEM`, `UTMA`, `LOP3`, `LDSM`, `LDGSTS`, `HMMA`).

Usage:
    python3 cpp/common/check_sass.py <binary-or-cubin> [--cuobjdump PATH]
        [--no-spills] [--require-sass REGEX ...] [--require-ptx REGEX ...]
        [--forbid-sass REGEX ...]
"""
import argparse
import re
import shutil
import subprocess
import sys


def run_dump(cuobjdump: str, flag: str, target: str) -> str:
    res = subprocess.run([cuobjdump, flag, target], capture_output=True, text=True)
    if res.returncode != 0:
        sys.exit(f"cuobjdump {flag} failed on {target}:\n{res.stderr}")
    return res.stdout


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("target", help="Path to .cubin, .ptx, or CUDA executable")
    ap.add_argument("--cuobjdump", default=shutil.which("cuobjdump") or "/home/neoh/cuda13/bin/cuobjdump")
    ap.add_argument("--no-spills", action="store_true", help="Fail if SASS contains STL/LDL local-memory spills")
    ap.add_argument("--require-sass", action="append", default=[], help="Regex that must match disassembled SASS")
    ap.add_argument("--forbid-sass", action="append", default=[], help="Regex that must NOT match disassembled SASS")
    ap.add_argument("--require-ptx", action="append", default=[], help="Regex that must match PTX")
    args = ap.parse_args()

    errors = []
    if args.no_spills or args.require_sass or args.forbid_sass:
        sass = run_dump(args.cuobjdump, "-sass", args.target)
        if not sass.strip():
            errors.append(f"No SASS found in {args.target}")
        if args.no_spills:
            spills = re.findall(r"\b(?:STL|LDL)(?:\.\w+)*\b", sass)
            if spills:
                errors.append(f"Found {len(spills)} register spill instructions in SASS: {spills[:6]}")
        for pat in args.require_sass:
            if not re.search(pat, sass, re.I):
                errors.append(f"Required SASS pattern not found: {pat}")
        for pat in args.forbid_sass:
            if re.search(pat, sass, re.I):
                errors.append(f"Forbidden SASS pattern matched: {pat}")

    if args.require_ptx:
        ptx = open(args.target, encoding="utf-8").read() if args.target.endswith(".ptx") else run_dump(args.cuobjdump, "-ptx", args.target)
        for pat in args.require_ptx:
            if not re.search(pat, ptx, re.I):
                errors.append(f"Required PTX pattern not found: {pat}")

    if errors:
        for e in errors:
            print(f"CONTRACT FAIL ({args.target}): {e}", file=sys.stderr)
        sys.exit(1)
    print(f"CONTRACT OK: {args.target}")


if __name__ == "__main__":
    main()
