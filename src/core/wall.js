import { TILE_KINDS, COPIES_PER_TILE } from "./tiles.js";
import { secureRandom } from "./random.js";

/**
 * A freshly shuffled 136-tile wall.
 * @param {() => number} [random] injectable RNG in [0, 1) so tests can be deterministic
 */
export function buildWall(random = secureRandom) {
  const wall = [];
  for (let t = 0; t < TILE_KINDS; t++) for (let k = 0; k < COPIES_PER_TILE; k++) wall.push(t);
  // Fisher–Yates
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  return wall;
}
