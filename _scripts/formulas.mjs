/* Makes the formulas of the built site, so that no browser has to do it:

     bundle exec jekyll build
     node _scripts/formulas.mjs _site

   The pages come out of Jekyll with their formulas as text, \( … \) and \[ … \]. This script finds them by the same rules as KaTeX's
   auto-render, writes what KaTeX makes of them into the page, and takes the scripts of KaTeX out (a figure that needs it loads it
   itself). Without this step, as in `jekyll serve`, site.js makes the formulas on the page, and they look the same.
   A formula with a mistake stops the build. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(process.argv[2] || "_site"), katex = createRequire(import.meta.url)("../assets/katex/katex.min.js");
const RAW = new Set(["script", "style", "textarea"]), SKIPPED = new Set(["noscript", "pre", "code", "option"]);      // the same as in site.js: no code and no figures
const TOKEN = /<!--[\s\S]*?-->|<\/?([a-zA-Z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</g, OPEN = /\\[([]/g;
const NAMED = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: "\u00a0" };

const mistakes = [], made = new Map();
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  if (name && !(name in NAMED)) throw new Error(`the sign ${all} isn't known here`);
  return name ? NAMED[name] : String.fromCodePoint(hex ? parseInt(hex, 16) : +dec);
});
function render(html, display) {
  const key = `${display}${html}`;
  if (!made.has(key)) made.set(key, `<span>${katex.renderToString(plain(html), { displayMode: display, throwOnError: true, strict: "ignore" })}</span>`);
  return made.get(key);
}
// The end of a formula, where all its braces are closed.
function endOf(text, right, from) {
  for (let i = from, depth = 0; i < text.length; i++) {
    if (depth <= 0 && text.startsWith(right, i)) return i;
    if (text[i] === "\\") i++; else if (text[i] === "{") depth++; else if (text[i] === "}") depth--;
  }
  return -1;
}
function formulas(text, page) {
  let out = "", at = 0;
  OPEN.lastIndex = 0;
  for (let m; (m = OPEN.exec(text)); ) {
    const display = m[0] === "\\[", start = m.index + 2, end = endOf(text, display ? "\\]" : "\\)", start);
    if (end < 0) { mistakes.push(`${page}: a formula without an end: ${text.slice(m.index, m.index + 80)}`); break; }
    try { out += text.slice(at, m.index) + render(text.slice(start, end), display); page.n++; } catch (e) { mistakes.push(`${page}: ${e.message}`); out += text.slice(at, end + 2); }
    at = OPEN.lastIndex = end + 2;
  }
  return out + text.slice(at);
}
function content(html, page) {
  let out = "", skipped = "", depth = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(html))) {
    const [token, tag] = m, name = tag && tag.toLowerCase(), close = token[1] === "/";
    if (!name) { out += skipped || token[0] === "<" ? token : formulas(token, page); continue; }
    out += token;
    if (skipped) { if (name === skipped) depth += close ? -1 : 1; if (!depth) skipped = ""; continue; }
    if (close) continue;
    if (RAW.has(name)) { const end = html.indexOf(`</${name}`, TOKEN.lastIndex); out += html.slice(TOKEN.lastIndex, end); TOKEN.lastIndex = end; continue; }
    const classes = (/\sclass="([^"]*)"/.exec(token) || ["", ""])[1].split(/\s+/);
    if (SKIPPED.has(name) || classes.includes("viz") || classes.includes("katex")) { skipped = name; depth = 1; }
  }
  return out;
}

let pages = 0, all = 0;
for (const file of fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".html")).sort()) {
  const html = fs.readFileSync(path.join(root, file), "utf8"), from = html.search(/<main\b[^>]*\bid="main"/), to = html.lastIndexOf("</main>");
  if (from < 0 || to < from || !html.includes("katex.min.js")) continue;
  const page = { n: 0, toString: () => file }, main = content(html.slice(from, to), page);
  // The page doesn't need KaTeX any more. Again and again until nothing is left, so that no new tag can come from the pieces
  let head = html.slice(0, from), before;
  do { before = head; head = head.replace(/<script\b[^>]*\/katex\/(?:contrib\/auto-render|katex)\.min\.js[^>]*><\/script>\n?/g, ""); } while (head !== before);
  fs.writeFileSync(path.join(root, file), head + main + html.slice(to));
  pages++; all += page.n;
}
if (mistakes.length) { console.error(mistakes.join("\n")); process.exit(1); }
console.log(`formulas: ${all} on ${pages} pages (${made.size} different ones)`);
