#!/usr/bin/env python3
"""Compiles and runs the examples of a chapter, and compares their output with the text.

    python3 _scripts/chapter-code.py _material_1/05.md [--keep DIR] [--only cpp|python] [-v]

The chapters of Parts I and II have their examples in C++ and in Python. This
program reads the fenced blocks of a chapter in order.

* C++: a block with definitions (functions, classes, using) adds them. A newer
  definition with the same name replaces the older one. A block with
  statements becomes a function that runs with the definitions of this moment.
  A block with `int main(` is a program of its own.
* Python: all blocks run one after another in one namespace.

What is compared: a comment at the end of a line that prints something
(`std::println("{}", x);  // 5`, `print(x) # 5`). If there are no such comments,
it is the next block without a language, unless this is an error message. Such
a block can be for one language: write {: .in-cpp } or {: .in-py } below it.

A Liquid comment before a block changes how it is used. It is not in the page.

    {% comment %}code: skip{% endcomment %}       do not use the next pair of blocks
    {% comment %}code: compile{% endcomment %}    compile it, but do not run it
    {% comment %}code: any-output{% endcomment %} run it, but do not compare the output
    {% comment %}code: reset{% endcomment %}      forget all earlier definitions
    {% comment %}code: continue{% endcomment %}   C++: go on with the variables of the block before
    {% comment %}code: keep{% endcomment %}       C++: all later blocks can use the variables of this block
    {% comment %}code: later{% endcomment %}      use this pair after the next pair, which has what it needs
    {% comment %}code: in Stack{% endcomment %}   the functions and variables are members of this class, and take the
                                               place of its members with the same names. The lines `public:` and
                                               `private:` say where they go
    {% comment %}code: stops{% endcomment %}      this must stop with an error, and the next block has the message
    {% comment %}code: c++26{% endcomment %}      C++: compile it with -std=c++26 -fcontracts, and then forget it
    {% comment %}code: use week41/lanes.hpp{% endcomment %}   C++: this block and all later ones can use this header of cpp/,
                                               and its namespace (w41)

A block with {{ needs {% raw %} on the line before it and {% endraw %} on the
line after it (or after the block in the other language).

The compiler is $CXX, or g++ (GCC 16). It uses the options of the `debug`
preset, thus AddressSanitizer and UndefinedBehaviorSanitizer check each example.

The chapters of Part VI have code for the GPU. There, the compiler is $CUDACXX,
or nvcc (CUDA 13.5), and $CXX is the compiler for the host. The computer needs
a GPU to run the examples.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import os
import platform
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import textwrap
from pathlib import Path

FENCE = re.compile(r"^(\s*)```(\S*)\s*$")
NOTE = re.compile(r"{%-?\s*comment\s*-?%}\s*code:\s*([\w +./-]+?)\s*{%-?\s*endcomment\s*-?%}")
CONTROL = {"for", "if", "while", "do", "switch", "return", "auto", "const", "try", "delete", "throw", "goto"}
STRING = re.compile(r'"(\\.|[^"\\])*"|\'(\\.|[^\'\\])\'')
REPO_ROOT = Path(__file__).resolve().parent.parent


def strip_attributes(s):
    """Strip C++ [[...]] attributes, including scoped/parameterized forms like [[gnu::target("avx512f")]]."""
    out, i, n = [], 0, len(s)
    outer_str = None
    while i < n:
        ch = s[i]
        if outer_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(s[i + 1])
                i += 2
                continue
            if ch == outer_str:
                outer_str = None
            i += 1
            continue
        if ch == '"' or (ch == "'" and not (i > 0 and s[i - 1].isalnum() and i + 1 < n and s[i + 1].isalnum())):
            outer_str = ch
            out.append(ch)
            i += 1
            continue
        if s[i:i + 2] == "[[":
            depth, j = 2, i + 2
            in_str = None
            while j < n and depth > 0:
                c = s[j]
                if in_str:
                    if c == "\\" and j + 1 < n:
                        j += 2
                        continue
                    if c == in_str:
                        in_str = None
                elif c == '"' or (c == "'" and not (j > 0 and s[j - 1].isalnum() and j + 1 < n and s[j + 1].isalnum())):
                    in_str = c
                elif c == "[":
                    depth += 1
                elif c == "]":
                    depth -= 1
                j += 1
            if depth == 0:
                i = j
                while i < n and s[i].isspace():
                    i += 1
                continue
        out.append(ch)
        i += 1
    return "".join(out)


def parse_marked_output(stdout):
    """Parse \x01<line>\n<body> records without crashing on truncated output."""
    got = {}
    for part in stdout.split("\x01")[1:]:
        if "\n" not in part:
            continue
        head, body = part.split("\n", 1)
        if head.isdigit():
            got[int(head)] = body
    return got


def blocks(text):
    """The fenced blocks: (line, language, code, notes, touches), where touches means directly after the block before."""
    out, lines, i, notes, gap = [], text.split("\n"), 0, [], True
    while i < len(lines):
        for m in NOTE.finditer(lines[i]):
            notes.append(m.group(1))
        m = FENCE.match(lines[i])
        if not m:
            if lines[i].strip() and not NOTE.search(lines[i]) and not lines[i].startswith("{:"):
                gap = True
            i += 1
            continue
        start, body = i + 1, []
        i += 1
        while i < len(lines) and not FENCE.match(lines[i]):
            body.append(lines[i])
            i += 1
        # An output block can be for one language only: {: .in-cpp } or {: .in-py } on the next line.
        only = re.match(r"{:.*\.in-(cpp|py)\b", lines[i + 1]) if i + 1 < len(lines) and not m.group(2) else None
        out.append((start, m.group(2).split("?")[0] or (f"only-{only.group(1)}" if only else ""), textwrap.dedent("\n".join(body)), notes, not gap))
        notes, gap, i = [], False, i + 1
    return out


def chunks(code):
    """The top-level pieces of C++ code: [(text, is a definition, name)]."""
    out, cur, depth, paren = [], [], 0, 0
    for line in code.split("\n"):
        bare = STRING.sub('""', line).split("//")[0]
        if not cur and not line.strip():
            continue
        cur.append(line)
        if line.startswith("#"):
            out.append("\n".join(cur)); cur = []; continue
        depth += bare.count("{") - bare.count("}")
        paren += bare.count("(") - bare.count(")")
        end = bare.rstrip()
        if depth == 0 and paren == 0 and (end.endswith(("}", ";", "};"))):
            out.append("\n".join(cur)); cur = []
        elif depth == 0 and paren == 0 and not end and all(x.strip().startswith("//") or not x.strip() for x in cur):
            continue  # a comment that belongs to the next piece
    if cur and any(x.strip() and not x.strip().startswith("//") for x in cur):
        out.append("\n".join(cur))
    result = []
    for c in out:
        code = "\n".join(x for x in c.split("\n") if not x.strip().startswith("//")).strip()
        if code.startswith("#"):
            result.append((c, True, code)); continue
        clean = strip_attributes(code).strip()
        first = re.match(r"[\w:]+", clean)
        word = first.group(0) if first else ""
        m = re.match(r"(?:template\s*<[^{;]*?>\s*)?concept\s+(\w+)\s*=", clean, flags=re.S)
        if m:
            result.append((c, True, m.group(1))); continue
        m = re.match(r"(?:template\s*<[^{;]*?>\s*(?:requires[^{;]*?)?)?(?:struct|class|enum class|enum|union)\s+([\w:]+(?:<[^{;]*>)?)", clean)
        if m:
            result.append((c, True, m.group(1))); continue
        m = re.match(r"using\s+(\w+)\s*=", clean) or re.match(r"using\s+[\w:]+::(\w+)\s*;", clean) or re.match(r"namespace\s+(\w+)\s*=", clean)
        if m or clean.startswith("using namespace"):
            result.append((c, True, m.group(1) if m else clean)); continue
        if clean.startswith(("constexpr ", "inline constexpr", "static_assert")):
            m = re.match(r"(?:inline\s+)?constexpr\s+[\w:<>, ]+?\s+(\w+)\s*(=|\{|\()", clean)
            result.append((c, True, m.group(1) if m else clean)); continue
        stripped = "\n".join(STRING.sub('""', x).split("//")[0] for x in clean.split("\n"))  # they can have braces too
        body = stripped.find("{")
        head = stripped[:body] if body >= 0 else stripped
        sig = strip_attributes(head).strip()
        sig = re.sub(r"^template\s*<.*?>\s*\n?(\s*requires[^\n]*\n)?", "", sig, flags=re.S).strip()
        m = re.match(r"^[\w:<>,&*\s]+?[\s&*]((?:\w+::)*(?:operator\s*\S+|~?\w+))\s*\(", sig) or re.match(r"^((?:\w+::)+~?\w+)\s*\(", sig)
        is_function = bool(m) and body >= 0 and word not in CONTROL and stripped.rstrip().endswith("}") and "=" not in sig.split("(")[0]
        if word == "const" and m and body >= 0 and stripped.rstrip().endswith("}") and "=" not in sig.split("(")[0] and "(" in sig:
            is_function = True
        if word == "auto" and m and body >= 0 and "=" not in sig.split("(")[0]:
            is_function = True
        result.append((c, is_function, m.group(1) if is_function else ""))
    return result


COMMENT = {False: re.compile(r".*;\s*//\s?(.*)$"), True: re.compile(r"print\(.*\)\s*#\s?(.*)$")}


def wanted(code, python):
    """The output in the comments of the lines that print, or None if a line that prints has no comment."""
    out, prints = [], 0
    for line in code.split("\n"):
        s = line.strip()
        if (python and re.match(r"print\(", s)) or (not python and re.match(r"std::println\(|std::cout", s)):
            prints += 1
            m = COMMENT[python].match(s)
            if m and m.group(1).strip():
                out.append(m.group(1).strip())
    return out if prints and len(out) == prints else None


def close(a, b):
    a, b = [x.rstrip() for x in a.rstrip("\n").split("\n")], [x.rstrip() for x in b.rstrip("\n").split("\n")]
    if len(a) != len(b):
        return False
    return all(x == y or (y.endswith("...") and x.startswith(y[:-3])) for x, y in zip(a, b))


def with_methods(cls, code):
    """The class with the functions and the variables of a block as its members."""
    lines = cls.rstrip("\n").split("\n")
    parts = re.split(r"^(public|private):[ \t]*$", code, flags=re.M)  # text, label, text, label, text ...
    for label, part in zip([None, *parts[1::2]], parts[::2]):
        for text, is_function, name in chunks(textwrap.dedent(part)):
            new = textwrap.indent(text, "    ").split("\n")
            if not is_function:
                m = re.match(r"[\w:<>,&*\s]*[\s&*>](\w+)\s*(?:=[^=].*|\{.*\})?;$", STRING.sub('""', "\n".join(x.split("//")[0] for x in text.split("\n"))).strip(), re.S)
                if not m:
                    raise ValueError("a block with the note `in` can only have functions and variables")
                old = next((k for k, x in enumerate(lines) if re.match(rf"    [^\s/].*[\s&*>]{m.group(1)}\s*(=|\{{|;)", x) and "(" not in x.split("//")[0]), None)
                lines[slice(len(lines) - 1, len(lines) - 1) if old is None else slice(old, old + 1)] = new
                continue
            start = next((k for k, x in enumerate(lines) if re.match(r"    [^\s/].*[\s&*]" + re.escape(name) + r"\(", x) and not x.endswith(";")), None)
            if start is None:
                types = re.findall(r"^    (?:struct|class|enum class|enum|using) (\w+)", cls, re.M)
                below = label == "private" or any(re.search(rf"\b{t}\b", text.split("{")[0]) for t in types)
                at = len(lines) - 1 if below else next((k for k, x in enumerate(lines) if x.startswith("private:")), len(lines) - 1)
                lines[at:at] = new + [""]
            else:
                end = start if lines[start].endswith("}") else next(k for k in range(start, len(lines)) if lines[k].startswith("    }"))
                lines[start:end + 1] = new
    return "\n".join(lines) + "\n\n"


def in_class(notes):
    """The class that a note names: {% comment %}code: in Stack{% endcomment %}."""
    return next((n[3:].strip() for n in notes if n.startswith("in ")), None)


def in_order(found, notes):
    """The numbers of the blocks in the order in which they run. A pair with the note `later` comes after the next pair."""
    order, waiting = [], []
    for i, b in enumerate(found):
        if b[1] not in ("cpp", "python"):
            continue
        if "later" in notes[i]:
            waiting.append(i)
            continue
        order.append(i)
        last_of_pair = not (i + 1 < len(found) and found[i + 1][4] and found[i + 1][1] in ("cpp", "python") and found[i + 1][1] != b[1])
        if last_of_pair:
            order += waiting
            waiting = []
    return order + waiting


class Report:
    def __init__(self, name, verbose):
        self.name, self.verbose, self.good, self.bad = name, verbose, 0, 0

    def compare(self, line, lang, got, want):
        if want is None:
            if self.verbose:
                print(f"{self.name}:{line}: {lang}, not compared:\n{textwrap.indent(got.rstrip(), '    ')}")
            self.good += 1
        elif close(got, want):
            self.good += 1
        else:
            self.bad += 1
            print(f"{self.name}:{line}: {lang}: other output\n  the text:\n{textwrap.indent(want.rstrip(), '    ')}\n  the program:\n{textwrap.indent(got.rstrip(), '    ')}")

    def fail(self, line, lang, text):
        self.bad += 1
        print(f"{self.name}:{line}: {lang}: {text}")


HEADERS = """algorithm array bit bitset cassert cctype charconv chrono cmath compare concepts cstddef cstdint cstdio cstdlib deque expected flat_map flat_set
forward_list format functional generator initializer_list iostream iterator limits list map memory numbers numeric optional print queue random ranges
set span stack stdexcept string string_view tuple type_traits unordered_map unordered_set utility variant vector""".split()
OPTIONAL_HEADERS = ["mdspan"]
CUDA_HEADERS = """cub/device/device_reduce.cuh cub/device/device_scan.cuh cuda/algorithm cuda/atomic cuda/buffer cuda/devices cuda/execution
cuda/iterator cuda/launch cuda/std/algorithm cuda/std/array cuda/std/bit cuda/std/cmath cuda/std/cstdint cuda/std/execution cuda/std/functional
cuda/std/limits cuda/std/numeric cuda/std/span cuda/std/type_traits cuda/std/utility cuda/stream cuda/warp""".split()


def expected_of(all_blocks, i, lang, python):
    """What the text says about the output of block i."""
    want = wanted(all_blocks[i][2], python)
    j = i + 1
    while j < len(all_blocks) and all_blocks[j][4] and all_blocks[j][1] in ("cpp", "python") and all_blocks[j][1] != lang:
        j += 1
    while j < len(all_blocks) and all_blocks[j][1] == ("only-cpp" if python else "only-py"):
        j += 1  # the output of the other language
    if want is None and j < len(all_blocks) and all_blocks[j][1] in ("", "text", "only-py" if python else "only-cpp") and not re.search(r"\b(error|ERROR):|Assertion", all_blocks[j][2]):
        return all_blocks[j][2]  # the next block has the output, also if some text stands between them
    return "\n".join(want) if want is not None else None


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("chapter")
    parser.add_argument("--keep", help="a folder for the programs")
    parser.add_argument("--only", choices=["cpp", "python"])
    parser.add_argument("-j", "--jobs", type=int, default=min(8, os.cpu_count() or 1), help="parallel C++ build jobs")
    parser.add_argument("-v", action="store_true", help="also show the output that the text does not have")
    args = parser.parse_args()
    text = Path(args.chapter).read_text()
    # {% highlight python linenos %} … {% endhighlight %} is a fenced block too.
    text = re.sub(r"{%\s*highlight (\w+)[^%]*%}", r"```\1", text)
    text = re.sub(r"{%\s*endhighlight\s*%}", "```", text)
    report = Report(args.chapter, args.v)
    # Jekyll would read {{ in a block as a variable of its own.
    for line, _, code, _, _ in blocks(re.sub(r"{%\s*raw\s*%}.*?{%\s*endraw\s*%}", lambda m: "\n" * m.group().count("\n"), text, flags=re.S)):
        if "{{" in code or "{%" in code:
            report.fail(line, "both", "this block has {{ or {%, so it needs {% raw %} before it and {% endraw %} after it")
    found = blocks(re.sub(r"{%\s*(?:end)?raw\s*%}", "", text))
    folder = Path(args.keep) if args.keep else Path(tempfile.mkdtemp(prefix="chapter-code-"))
    folder.mkdir(parents=True, exist_ok=True)
    try:
        # A note stands before the first block of a pair, and it is for both.
        notes, second = [], False
        for i, b in enumerate(found):
            second = bool(i and b[4] and not second and {b[1], found[i - 1][1]} == {"cpp", "python"})
            notes.append(notes[-1] if second and not b[3] else b[3])

        if args.only != "cpp":
            run_python(found, notes, report, folder)
        if args.only != "python":
            run_cpp(found, notes, report, folder, max(1, args.jobs))
        print(f"{args.chapter}: {report.good} examples agree with the text, {report.bad} do not")
        return 1 if report.bad else 0
    finally:
        if not args.keep:
            shutil.rmtree(folder, ignore_errors=True)


def run_python(found, notes, report, folder):
    parts, ask = ["import io, sys, contextlib\n__name__ = '__chapter__'\n_all = {}\n"], []
    for i in in_order(found, notes):
        line, lang, code, _, _ = found[i]
        if lang != "python" or any(n in ("skip", "skip-python") for n in notes[i]):
            continue
        if re.search(r"^\s*\.\.\.\s*$", code, re.M):
            continue
        name = folder / f"python_{line}.py"
        name.write_text(code + "\n")
        run = "compile" not in notes[i]
        cls = in_class(notes[i])
        call = "exec(_c, _all)" if not cls else f"_new = {{}}; exec(_c, _all, _new); [setattr(_all[{cls!r}], k, v) for k, v in _new.items()]"
        parts.append(f"_out = io.StringIO()\ntry:\n    with contextlib.redirect_stdout(_out):\n        _c = compile(open({str(name)!r}).read(), {str(name)!r}, 'exec')\n        {call if run else 'pass'}\n"
                     f"except Exception as e:\n    print(type(e).__name__ + ': ' + str(e), file=_out)\nprint('\\x01{line}')\nprint(_out.getvalue(), end='')\n")
        ask.append((i, line, run))
    if not ask:
        return
    (folder / "all.py").write_text("".join(parts))
    try:
        r = subprocess.run([sys.executable, "-I", str(folder / "all.py")], capture_output=True, text=True, timeout=300)
    except subprocess.TimeoutExpired:
        report.fail(0, "python", "execution timed out after 300s")
        return
    if r.returncode:
        report.fail(0, "python", r.stderr[-2000:])
    got = parse_marked_output(r.stdout)
    for i, line, run in ask:
        want = expected_of(found, i, "python", True) if run and "any-output" not in notes[i] else None
        if line not in got:
            report.fail(line, "python", "did not run")
        elif re.match(r"\w+Error: ", got[line].split("\n")[-2] if got[line].count("\n") else "") and want is None:
            report.fail(line, "python", got[line].strip().split("\n")[-1])
        else:
            report.compare(line, "python", got[line], want)


def build_cpp_target(cxx_cmd, flags, extra, src, exe, gpu, use_ccache, timeout=120):
    """Compile a C++ source into an executable, using -c + link on CPU so ccache can cache objects."""
    try:
        if gpu:
            return subprocess.run([*cxx_cmd, *flags, *extra, "-o", str(exe), str(src)], capture_output=True, text=True, timeout=timeout)
        obj = exe.with_suffix(".o")
        compile_prefix = ["ccache", *cxx_cmd] if use_ccache else cxx_cmd
        c = subprocess.run([*compile_prefix, *flags, *extra, "-c", str(src), "-o", str(obj)], capture_output=True, text=True, timeout=timeout)
        if c.returncode:
            return c
        link_flags = [
            f for f in [*flags, *extra]
            if f.startswith(("-g", "-fsanitize=", "-fno-sanitize-recover=", "-fcontracts", "-fopenmp", "-pthread"))
        ]
        l = subprocess.run([*cxx_cmd, *link_flags, str(obj), "-o", str(exe)], capture_output=True, text=True, timeout=timeout)
        if c.stderr or l.stderr:
            return subprocess.CompletedProcess(l.args, l.returncode, l.stdout, (c.stderr + l.stderr))
        return l
    except subprocess.TimeoutExpired as exc:
        out = exc.stdout.decode("utf-8", errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        return subprocess.CompletedProcess(exc.cmd, 124, out, f"compilation timed out after {timeout}s\n")


def run_cpp(found, notes, report, folder, jobs=1):
    gpu = "/_material_6/" in str(Path(report.name).resolve())
    cxx_raw = os.environ.get("CUDACXX", "nvcc") if gpu else os.environ.get("CXX", "g++")
    cxx_cmd = shlex.split(cxx_raw)
    use_ccache = not gpu and shutil.which("ccache") is not None and Path(cxx_cmd[0]).name != "ccache"
    suffix, headers = (".cu", HEADERS + CUDA_HEADERS) if gpu else (".cpp", HEADERS)
    if gpu:
        host_flags = ["-Wall", "-Wextra", "-Wshadow", "-fopenmp"]
        if platform.machine().lower() in {"x86_64", "amd64"}:
            host_flags.append("-march=x86-64-v3")
        flags = [
            "-std=c++23", "-ccbin", os.environ.get("CXX", "g++"), "-arch=native", "-O1", "-g", "-lineinfo",
            "-Xcompiler=" + ",".join(host_flags), "-DCCCL_ENABLE_ASSERTIONS",
        ]
    else:
        flags = [
            "-std=c++23", "-O1", "-g", "-D_GLIBCXX_ASSERTIONS",
            "-Wall", "-Wno-sign-compare", "-Wextra", "-Wpedantic", "-Wshadow",
            "-fsanitize=address,undefined", "-fno-sanitize-recover=undefined",
        ]
    unused = (
        ["-Xcompiler=-Wno-unused-variable,-Wno-unused-but-set-variable,-Wno-sign-compare"]
        if gpu
        else ["-Wno-unused-variable", "-Wno-unused-but-set-variable"]
    )
    include = "".join(f"#include <{h}>\n" for h in headers)
    include += "".join(f"#if __has_include(<{h}>)\n#include <{h}>\n#endif\n" for h in OPTIONAL_HEADERS)
    cpp_inc = f"-I{REPO_ROOT / 'cpp'}"
    common_inc = f"-I{REPO_ROOT / 'cpp' / 'common'}"
    defs, runs, programs, counter, kept = {}, [], [], 0, ""
    for i in in_order(found, notes):
        line, lang, code, _, _ = found[i]
        if lang != "cpp":
            continue
        if "reset" in notes[i]:
            defs, kept = {}, ""
        for n in notes[i]:
            m = re.fullmatch(r"use (week(\d+)/[\w.]+)", n)
            if m:
                if cpp_inc not in flags:
                    flags += [cpp_inc, common_inc]
                include += f'#include "{m.group(1)}"\nusing namespace w{m.group(2)};\n'
        if any(n in ("skip", "skip-cpp") for n in notes[i]) or re.search(r"^\s*(\.\.\.|// \.\.\.)\s*$", code, re.M):
            continue
        if re.search(r"\bint main\(", code):
            programs.append((i, line, code))
            continue
        if "stops" in notes[i] or "c++26" in notes[i]:  # a program of its own, with the definitions of this moment
            now, pieces = dict(defs), chunks(code)
            cls = in_class(notes[i])
            if cls:
                now[cls], pieces = with_methods(now[cls], code), []
            for t, d, n in pieces:
                if d:
                    now[n] = t + "\n\n"
            body = "\n".join(t for t, d, _ in pieces if not d)
            programs.append((i, line, include + "\n" + "".join(now.values()) + f"int main() {{\n{body}\n}}\n"))
            continue
        if in_class(notes[i]):
            cls = in_class(notes[i])
            defs[cls] = with_methods(defs[cls], code)
            runs.append((i, line, dict(defs), "", False))
            continue
        pieces = chunks(code)
        for t, _, _ in pieces:  # a header that isn't in the list yet
            header = t.split("//")[0].strip()
            if header.startswith("#include") and header not in include:
                include += header + "\n"
        new = [(t, n) for t, d, n in pieces if d and not t.startswith("#include")]
        # A newer definition takes the place of the older one, so the functions that call it still find it.
        # If the block also has new names, it goes to the end, because it probably needs them.
        fresh = any(n not in defs for _, n in new)
        # But if it begins with a newer version of something, everything stays where it was, and a new name
        # comes after the one before it. (This is how you would change your own file.)
        if fresh and new[0][1] in defs:
            places = list(defs)
            for (_, before), (_, n) in zip(new, new[1:]):
                if n not in places:
                    places.insert(places.index(before) + 1, n)
            defs, fresh = {n: defs.get(n, "") for n in places}, False
        for _, n in new:
            if fresh:
                defs.pop(n, None)
            elif n in defs:
                defs[n] = ""
        for t, n in new:
            defs[n] = defs.get(n, "") + t + "\n\n"
        statements = "\n".join(t for t, d, _ in pieces if not d)
        counter += 1
        if "keep" in notes[i]:
            before = kept  # a block that is kept can use the variables of the earlier ones too
            kept += "\n".join(l for l in statements.split("\n") if not re.match(r"\s*std::print(ln)?\(", l)) + "\n"  # printed only once
            statements = before + statements
        elif kept and statements.strip():
            statements = kept + "{\n" + statements + "\n}"
        if "continue" in notes[i] and runs:
            statements = runs[-1][3] + '\nstd::fputs("\\x02", stdout);\n' + statements
        run = bool(statements.strip()) and "compile" not in notes[i]
        runs.append((i, line, dict(defs), statements, run))
    out = [include]
    # Only the newest state of the definitions and the blocks with statements need the compiler.
    for k, (i, line, d, statements, run) in enumerate(runs):
        last = k == len(runs) - 1
        changed = last or any(d[n] != runs[k + 1][2].get(n) for n in d)
        if not statements.strip() and not changed:
            continue
        out.append(f"\nnamespace block_{line} {{\n" + "".join(d.values()))
        if statements.strip():
            out.append(f"[[maybe_unused]] void run() {{\n#line {line + 1} \"{Path(report.name).name}\"\n{statements}\n}}\n")
        out.append("}\n")
    out.append("\nint main() {\n")
    ask = []
    for i, line, d, statements, run in runs:
        if run:
            out.append(f'    std::fputs("\\x01" "{line}\\n", stdout); block_{line}::run(); std::fflush(stdout);\n')
            ask.append((i, line))
    out.append("}\n")
    all_src = folder / f"all{suffix}"
    all_exe = folder / "all"
    all_src.write_text("".join(out))

    build_jobs = [(0, all_src, all_exe, unused)]
    prog_specs = []
    for i, line, code in programs:
        exe = folder / f"program_{line}"
        src = exe.with_suffix(suffix)
        src.write_text(code + "\n")
        more = ["-std=c++26", "-fcontracts"] if "c++26" in notes[i] else []
        build_jobs.append((line, src, exe, more))
        prog_specs.append((i, line, exe))

    env = dict(os.environ, UBSAN_OPTIONS="print_stacktrace=1")
    with ThreadPoolExecutor(max_workers=min(jobs, len(build_jobs))) as pool:
        built = list(pool.map(lambda j: build_cpp_target(cxx_cmd, flags, j[3], j[1], j[2], gpu, use_ccache), build_jobs))

    r_all = built[0]
    if r_all.returncode or r_all.stderr.strip():
        report.fail(0, "cpp", "the compiler says:\n" + textwrap.indent(r_all.stderr[:6000], "    "))
    if not r_all.returncode and ask:
        try:
            r = subprocess.run([str(all_exe)], capture_output=True, text=True, timeout=300, env=env)
        except subprocess.TimeoutExpired:
            report.fail(0, "cpp", "execution timed out after 300s")
            r = None
        if r is not None:
            got = parse_marked_output(r.stdout)
            if r.returncode:
                report.fail(0, "cpp", "the program stopped:\n" + textwrap.indent(r.stderr[:3000], "    "))
            for i, line in ask:
                want = expected_of(found, i, "cpp", False) if "any-output" not in notes[i] else None
                if line not in got:
                    report.fail(line, "cpp", "did not run")
                else:
                    report.compare(line, "cpp", got[line].split("\x02")[-1], want)

    for (i, line, exe), r_build in zip(prog_specs, built[1:]):
        if r_build.returncode or r_build.stderr.strip():
            report.fail(line, "cpp", "the compiler says:\n" + textwrap.indent(r_build.stderr[:3000], "    "))
        if r_build.returncode or "compile" in notes[i]:
            continue
        try:
            r = subprocess.run([str(exe)], capture_output=True, text=True, timeout=120, env=env)
        except subprocess.TimeoutExpired:
            report.fail(line, "cpp", "execution timed out after 120s")
            continue
        want = expected_of(found, i, "cpp", False) if "any-output" not in notes[i] else None
        if "stops" in notes[i] and not r.returncode:
            report.fail(line, "cpp", "this should stop with an error, but it does not")
            continue
        report.compare(line, "cpp", r.stdout + (r.stderr if r.returncode else ""), want)


if __name__ == "__main__":
    sys.exit(main())
