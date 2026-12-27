/* Five stalks, one for each time complexity. A step is one centimetre, and all heights are in metres. */
"use strict";
const KINDS = [["log n", (n) => Math.log2(n)], ["n", (n) => n], ["n log n", (n) => n * Math.log2(n)], ["n²", (n) => n * n], ["n³", (n) => n * n * n]];
const heights = (n) => KINDS.map(([, f]) => f(n) / 100);
/* Two digits are enough: 6.6 cm, 100 m, 10,000 km */
const UNITS = { en: ["cm", "m", "km", "million km", "billion km", "light years"], fi: ["cm", "m", "km", "miljoonaa km", "miljardia km", "valovuotta"] };
function long(m, lang = "en") { const k = m < 1 ? 0 : m < 1000 ? 1 : m < 1e9 ? 2 : m < 1e12 ? 3 : m < 9.46e15 ? 4 : 5, v = m / [0.01, 1, 1000, 1e9, 1e12, 9.46e15][k], d = v < 10 ? 1 : v < 100 ? 0 : 1 - Math.floor(Math.log10(v)), x = d >= 0 ? Number(v.toFixed(d)) : Math.round(v / 10 ** -d) * 10 ** -d; return `${x.toLocaleString(lang === "fi" ? "fi-FI" : "en-US")} ${UNITS[lang][k]}`; }
