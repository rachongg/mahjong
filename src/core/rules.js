/**
 * The winning hand: 4 sets plus a pair. A set is a Pung (three of a kind), a Kong (four of a
 * kind) or a Chow (three in a row in one suit).
 *
 * One more rule: a hand with any Chow in it must be one suit, plus any winds and dragons.
 * A hand of only Pungs and Kongs can mix suits freely.
 *
 * Everything here is pure, over 34-length count vectors of the concealed tiles plus the declared
 * melds. "Shanten" is how many tiles away from ready a hand is; COMPLETE (-1) means it wins.
 */
import { FIRST_HONOR, SUIT_SIZE, suitOf } from "./tiles.js";
import { shantenRegular, COMPLETE } from "./shanten.js";

export { COMPLETE };

/** @typedef {{ type: "pung" | "kong" | "chow", tiles: number[] }} MeldLike */

/** Far from winning: a shape the hand can no longer make. */
const IMPOSSIBLE = 99;

/**
 * Tiles away from a winning hand: the closer of the two ways to win.
 *   - Pungs only (any suits): impossible once a Chow has been declared.
 *   - One suit plus honors (Chows allowed): only tiles of that suit and honors help, so the
 *     other suits are left out of the count. Impossible for a suit if a declared meld is in
 *     another suit.
 * @param {number[]} c concealed tiles as counts
 * @param {MeldLike[]} melds declared melds
 */
export function winShanten(c, melds) {
  const hasChow = melds.some((m) => m.type === "chow");
  let best = hasChow ? IMPOSSIBLE : shantenRegular(c, melds.length, false);

  for (let suit = 0; suit < 3 && best > COMPLETE; suit++) {
    if (melds.some((m) => m.tiles.some((t) => suitOf(t) !== suit && suitOf(t) !== 3))) continue;
    const only = c.map((n, t) => (t < FIRST_HONOR && Math.floor(t / SUIT_SIZE) !== suit ? 0 : n));
    best = Math.min(best, shantenRegular(only, melds.length));
  }
  return best;
}

/**
 * Can a hand with these declared melds still win at all? Not once it has a Chow and its
 * declared sets cover more than one suit (honors don't count).
 * @param {MeldLike[]} melds
 */
export function meldsCanWin(melds) {
  if (!melds.some((m) => m.type === "chow")) return true;
  const suits = new Set(
    melds
      .flatMap((m) => m.tiles)
      .filter((t) => suitOf(t) < 3)
      .map(suitOf),
  );
  return suits.size <= 1;
}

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
  let runs = false;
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
    if (runs && t < FIRST_HONOR && t % 9 <= 6 && c[t + 1] && c[t + 2]) {
      (c[t]--, c[t + 1]--, c[t + 2]--);
      sets.push([t, t + 1, t + 2]);
      if (split()) return true;
      sets.pop();
      (c[t]++, c[t + 1]++, c[t + 2]++);
    }
    return false;
  };

  // Triples only first, so a mixed-suit hand of triples is never shown with runs in it.
  for (runs of [false, true])
    for (let p = 0; p < 34; p++) {
      if (c[p] < 2) continue;
      c[p] -= 2;
      if (split()) return [...sets, [p, p]];
      c[p] += 2;
    }
  return null;
}
