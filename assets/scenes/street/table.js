/* The hash table itself: open addressing with linear probing. A place is empty (null), has a cone (a key was removed here), or has a key.
   Each operation returns the places that it looks at, in this order, because the cars and the light in the picture take the same way. */
"use strict";
const CONE = "cone";
class Table {
  constructor(n = 10, places = null) { this.n = n; this.at = places ? places.slice() : Array(n).fill(null); }
  copy() { return new Table(this.n, this.at); }
  home(x) { return x % this.n; }
  /* A cone doesn't stop the search, an empty place does. After n places we've seen all of them. */
  find(x) {
    const seen = [];
    for (let i = 0, p = this.home(x); i < this.n; i++, p = (p + 1) % this.n) {
      seen.push(p); if (this.at[p] === null) break; if (this.at[p] === x) return { seen, place: p };
    }
    return { seen, place: -1 };
  }
  /* The first place without a car, and that may be one with a cone. A key is never here twice. */
  insert(x) {
    if (this.find(x).place >= 0) return null; const seen = [];
    for (let i = 0, p = this.home(x); i < this.n; i++, p = (p + 1) % this.n) {
      seen.push(p); if (this.at[p] === null || this.at[p] === CONE) { const cone = this.at[p] === CONE; this.at[p] = x; return { seen, place: p, cone }; }
    }
    return null;
  }
  /* mark: leave a cone. Without it the place becomes empty, and later searches can miss a key behind it. */
  remove(x, mark = true) { const f = this.find(x); if (f.place >= 0) this.at[f.place] = mark ? CONE : null; return f; }
  get full() { return this.at.every((k) => k !== null && k !== CONE); }
}
