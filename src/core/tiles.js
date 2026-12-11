/**
 * Tile model.
 *
 * A tile is an integer "type" 0–33:
 *   0–8   characters 1–9
 *   9–17  coins 1–9
 *   18–26 bamboo 1–9
 *   27–30 winds (East, South, West, North)
 *   31–33 dragons (red, green, white)
 * A negative value means a face-down tile.
 *
 * @typedef {number} Tile
 */

export const TILE_KINDS = 34;
export const COPIES_PER_TILE = 4;
export const FACE_DOWN = -1;

export const SUIT_SIZE = 9;
export const FIRST_HONOR = 27;
export const FIRST_WIND = 27;
export const FIRST_DRAGON = 31;
export const RED_DRAGON = 31;
export const GREEN_DRAGON = 32;
export const WHITE_DRAGON = 33;

export const SUIT_EN = ["Character", "Coin", "Bamboo"];
export const WINDS_CJK = "東南西北";
export const WIND_EN = ["East", "South", "West", "North"];
export const DRAGON_EN = ["Red", "Green", "White"];

/** Terminals (1s and 9s) and honors: the thirteen orphans. */
export const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

export const isHonor = (t) => t >= FIRST_HONOR;
export const isDragon = (t) => t >= FIRST_DRAGON;
/** 0–2 for the numbered suits, 3 for honors. */
export const suitOf = (t) => (t < FIRST_HONOR ? Math.floor(t / SUIT_SIZE) : 3);
/** 0-based rank within a suit (0 = "1", 8 = "9"). Only meaningful for suited tiles. */
export const rankOf = (t) => t % SUIT_SIZE;
export const isTermOrHonor = (t) => isHonor(t) || rankOf(t) === 0 || rankOf(t) === 8;
/** The wind tile for a wind index 0–3 (East..North). */
export const windTile = (w) => FIRST_WIND + w;

/** @param {Tile} t */
export function tileName(t) {
  if (t < FIRST_HONOR) return `${rankOf(t) + 1} ${SUIT_EN[suitOf(t)]}`;
  if (t < FIRST_DRAGON) return `${WIND_EN[t - FIRST_WIND]} Wind`;
  return `${DRAGON_EN[t - FIRST_DRAGON]} Dragon`;
}

/** @param {Tile[]} tiles @returns {number[]} a 34-length count vector */
export function counts(tiles) {
  const c = new Array(TILE_KINDS).fill(0);
  for (const t of tiles) c[t]++;
  return c;
}

export const byTile = (a, b) => a - b;
export const sortedTiles = (tiles) => tiles.slice().sort(byTile);

/** Remove one copy of `t` from `tiles` in place. Throws if absent, which would be a logic bug. */
export function removeTile(tiles, t) {
  const i = tiles.indexOf(t);
  if (i < 0) throw new Error(`Tile ${t} not in hand`);
  tiles.splice(i, 1);
}
