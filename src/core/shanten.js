/**
 * Hand analysis: shanten (tiles away from ready) and complete-hand decompositions.
 * All functions here are pure and operate on 34-length count vectors.
 */
import { ORPHANS, TILE_KINDS, FIRST_HONOR, SUIT_SIZE } from "./tiles.js";

/** Shanten value meaning "this is a complete, winning hand". */
export const COMPLETE = -1;

/**
 * For one suit (or the honors), every non-dominated (melds, partial sets, pair) combination.
 * Results are memoized by the suit's count pattern.
 * @type {Map<string, number[][]>}
 */
const groupMemo = new Map();

function groupOptions(a, sequences) {
  const key = (sequences ? "s" : "h") + a.join("");
  const cached = groupMemo.get(key);
  if (cached) return cached;

  const found = new Set();
  const n = a.length;
  const b = a.slice();
  // m = complete sets, t = partial sets (taatsu), p = pair taken (0/1)
  const rec = (i, m, t, p) => {
    while (i < n && !b[i]) i++;
    if (i === n) {
      found.add(m * 100 + t * 10 + p);
      return;
    }
    if (b[i] >= 3) {
      b[i] -= 3;
      rec(i, m + 1, t, p);
      b[i] += 3;
    }
    if (sequences && i + 2 < n && b[i + 1] && b[i + 2]) {
      b[i]--;
      b[i + 1]--;
      b[i + 2]--;
      rec(i, m + 1, t, p);
      b[i]++;
      b[i + 1]++;
      b[i + 2]++;
    }
    if (b[i] >= 2) {
      b[i] -= 2;
      if (!p) rec(i, m, t, 1);
      rec(i, m, t + 1, p);
      b[i] += 2;
    }
    if (sequences && i + 1 < n && b[i + 1]) {
      b[i]--;
      b[i + 1]--;
      rec(i, m, t + 1, p);
      b[i]++;
      b[i + 1]++;
    }
    if (sequences && i + 2 < n && b[i + 2]) {
      b[i]--;
      b[i + 2]--;
      rec(i, m, t + 1, p);
      b[i]++;
      b[i + 2]++;
    }
    b[i]--;
    rec(i, m, t, p);
    b[i]++;
  };
  rec(0, 0, 0, 0);

  const all = [...found].map((v) => [Math.floor(v / 100), Math.floor(v / 10) % 10, v % 10]);
  const pareto = all.filter((x) => !all.some((y) => y !== x && y[0] >= x[0] && y[1] >= x[1] && y[2] >= x[2]));
  groupMemo.set(key, pareto);
  return pareto;
}

/**
 * Shanten for the standard 4 sets + pair shape.
 * @param {number[]} c count vector of concealed tiles
 * @param {number} melds number of declared melds
 */
export function shantenRegular(c, melds) {
  const g = [
    groupOptions(c.slice(0, SUIT_SIZE), true),
    groupOptions(c.slice(SUIT_SIZE, 2 * SUIT_SIZE), true),
    groupOptions(c.slice(2 * SUIT_SIZE, FIRST_HONOR), true),
    groupOptions(c.slice(FIRST_HONOR), false),
  ];
  let best = 8;
  for (const a of g[0])
    for (const b of g[1]) {
      if (a[2] + b[2] > 1) continue;
      for (const d of g[2]) {
        if (a[2] + b[2] + d[2] > 1) continue;
        for (const e of g[3]) {
          const p = a[2] + b[2] + d[2] + e[2];
          if (p > 1) continue;
          const m = melds + a[0] + b[0] + d[0] + e[0];
          const t = a[1] + b[1] + d[1] + e[1];
          const s = 8 - 2 * m - Math.min(t, Math.max(0, 4 - m)) - p;
          if (s < best) best = s;
        }
      }
    }
  return best;
}

/** Shanten for seven pairs. */
export function shantenSevenPairs(c) {
  let pairs = 0;
  let kinds = 0;
  for (const x of c) {
    if (x >= 2) pairs++;
    if (x) kinds++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

/** Shanten for thirteen orphans. */
export function shantenThirteenOrphans(c) {
  let kinds = 0;
  let pair = 0;
  for (const t of ORPHANS) {
    if (c[t]) kinds++;
    if (c[t] >= 2) pair = 1;
  }
  return 13 - kinds - pair;
}

/** Best shanten over every winning shape available (special hands need a fully concealed hand). */
export function shanten(c, melds) {
  let s = shantenRegular(c, melds);
  if (!melds) s = Math.min(s, shantenSevenPairs(c), shantenThirteenOrphans(c));
  return s;
}

export const isComplete = (c, melds) => shanten(c, melds) === COMPLETE;

/**
 * @typedef {{ type: "pung" | "chow", t: number }} Set  `t` is the lowest tile of the set.
 * @typedef {{ pair: number, sets: Set[] }} Decomposition
 */

/**
 * Every way to split a complete concealed hand into sets plus a pair (used for scoring).
 * @param {number[]} c0 count vector
 * @returns {Decomposition[]}
 */
export function decompositions(c0) {
  const out = [];
  const c = c0.slice();
  for (let p = 0; p < TILE_KINDS; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    const sets = [];
    const rec = (i) => {
      while (i < TILE_KINDS && !c[i]) i++;
      if (i === TILE_KINDS) {
        out.push({ pair: p, sets: sets.slice() });
        return;
      }
      if (c[i] >= 3) {
        c[i] -= 3;
        sets.push({ type: "pung", t: i });
        rec(i);
        sets.pop();
        c[i] += 3;
      }
      if (i < FIRST_HONOR && i % SUIT_SIZE <= 6 && c[i + 1] && c[i + 2]) {
        c[i]--;
        c[i + 1]--;
        c[i + 2]--;
        sets.push({ type: "chow", t: i });
        rec(i);
        sets.pop();
        c[i]++;
        c[i + 1]++;
        c[i + 2]++;
      }
    };
    rec(0);
    c[p] += 2;
  }
  return out;
}
