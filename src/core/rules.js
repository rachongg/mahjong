/**
 * The winning hands. A hand is 4 sets plus a pair (or Thirteen orphans), and it must be one of:
 *
 *  - One suit: if any set is a run (like 3-4-5), every tile in the hand, melds and pair included,
 *    must be in that one suit, except honors (winds and dragons): they're special and go with any
 *    suit, so a pung (or kong) of an honor, or a pair of one, can be part of the hand.
 *  - All pungs: four sets of three (or four) matching tiles plus a pair, in any suits or honors.
 *  - Thirteen orphans ("191919"): a 1 and a 9 of each suit, every wind and dragon, plus one more
 *    tile matching any of them. Only with nothing claimed.
 *
 * Everything here is pure, over 34-length count vectors of the concealed tiles plus the declared
 * melds. "Shanten" is how many tiles away from ready a hand is; COMPLETE (-1) means it wins.
 */
import { suitOf, FIRST_HONOR } from "./tiles.js";
import { shantenRegular, shantenThirteenOrphans, COMPLETE } from "./shanten.js";

export { COMPLETE };

/** @typedef {{ type: "pung" | "kong" | "chow", tiles: number[] }} MeldLike */

const NO_WAY = 99;

/** Shanten for an all-pungs hand (Infinity-like when a run has been claimed). */
export function shantenAllPungs(c, melds) {
  if (melds.some((m) => m.type === "chow")) return NO_WAY;
  let sets = melds.length;
  let pairs = 0;
  for (const x of c) {
    if (x >= 3) sets++;
    else if (x === 2) pairs++;
  }
  sets = Math.min(sets, 4);
  // A pair can be the eyes, or a pung waiting for its third tile.
  if (!pairs) return 8 - 2 * sets;
  return 8 - 2 * sets - Math.min(pairs - 1, 4 - sets) - 1;
}

/** Honors (winds and dragons) go with any suit. */
export const fitsSuit = (t, s) => t >= FIRST_HONOR || suitOf(t) === s;

/** Shanten for a hand in one suit plus any honors, the best of the three suits. */
export function shantenOneSuit(c, melds) {
  let best = NO_WAY;
  for (let s = 0; s < 3; s++) {
    if (!melds.every((m) => fitsSuit(m.tiles[0], s))) continue;
    // Every tile from another suit has to be thrown away; honors can stay (as pungs or the pair).
    const only = c.map((x, t) => (fitsSuit(t, s) ? x : 0));
    best = Math.min(best, shantenRegular(only, melds.length));
  }
  return best;
}

/**
 * Tiles away from a winning hand under these rules.
 * @param {number[]} c concealed tiles as counts
 * @param {MeldLike[]} melds declared melds
 */
export function winShanten(c, melds) {
  let s = Math.min(shantenAllPungs(c, melds), shantenOneSuit(c, melds));
  if (!melds.length) s = Math.min(s, shantenThirteenOrphans(c));
  return s;
}

/** Is this a winning hand? */
export const isWinningHand = (c, melds) => winShanten(c, melds) === COMPLETE;

/**
 * Split a finished hand's concealed tiles into its sets and pair, for showing how it won:
 * the sets first (pungs, then runs, low to high), then the pair. Pungs are tried before runs,
 * so a hand that is all pungs is shown that way. Null when the tiles don't split
 * (Thirteen orphans).
 * @param {number[]} tiles concealed tiles, winning tile included
 * @returns {number[][] | null}
 */
export function groupHand(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) c[t]++;
  if (tiles.length % 3 !== 2) return null;

  const sets = [];
  const split = () => {
    const t = c.findIndex((x) => x > 0);
    if (t < 0) return true;
    if (c[t] >= 3) {
      c[t] -= 3;
      sets.push([t, t, t]);
      if (split()) return true;
      sets.pop();
      c[t] += 3;
    }
    if (t < FIRST_HONOR && t % 9 <= 6 && c[t + 1] && c[t + 2]) {
      (c[t]--, c[t + 1]--, c[t + 2]--);
      sets.push([t, t + 1, t + 2]);
      if (split()) return true;
      sets.pop();
      (c[t]++, c[t + 1]++, c[t + 2]++);
    }
    return false;
  };

  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    if (split()) return [...sets, [p, p]];
    c[p] += 2;
  }
  return null;
}
