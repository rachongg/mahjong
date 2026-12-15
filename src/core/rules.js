/**
 * The winning hand: 4 sets plus a pair. A set is a Pung (three of a kind), a Kong (four of a
 * kind) or a Chow (three in a row in one suit). Any mix of suits and honors is fine.
 *
 * Everything here is pure, over 34-length count vectors of the concealed tiles plus the declared
 * melds. "Shanten" is how many tiles away from ready a hand is; COMPLETE (-1) means it wins.
 */
import { FIRST_HONOR } from "./tiles.js";
import { shantenRegular, COMPLETE } from "./shanten.js";

export { COMPLETE };

/** @typedef {{ type: "pung" | "kong" | "chow", tiles: number[] }} MeldLike */

/**
 * Tiles away from a winning hand.
 * @param {number[]} c concealed tiles as counts
 * @param {MeldLike[]} melds declared melds
 */
export const winShanten = (c, melds) => shantenRegular(c, melds.length);

/** Is this a winning hand? */
export const isWinningHand = (c, melds) => winShanten(c, melds) === COMPLETE;

/**
 * Split a finished hand's concealed tiles into its sets and pair, for showing how it won:
 * the sets first (pungs, then runs, low to high), then the pair. Pungs are tried before runs,
 * so a hand that is all pungs is shown that way. Null when the tiles don't split.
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
