import { describe, it, expect } from "vitest";
import { buildWall } from "../src/core/wall.js";
import { counts } from "../src/core/tiles.js";
import { seededRandom } from "./helpers.js";
import { secureRandom } from "../src/core/random.js";

describe("buildWall", () => {
  it("has four of each of the 34 tiles", () => {
    const wall = buildWall();
    expect(wall).toHaveLength(136);
    expect(counts(wall).every((n) => n === 4)).toBe(true);
  });

  it("is reproducible with a seeded RNG", () => {
    expect(buildWall(seededRandom(7))).toEqual(buildWall(seededRandom(7)));
    expect(buildWall(seededRandom(7))).not.toEqual(buildWall(seededRandom(8)));
  });

  it("shuffles by default with the secure random source", () => {
    expect(buildWall).toHaveLength(0); // the argument is optional
    expect(buildWall()).not.toEqual(buildWall());
  });
});

describe("secureRandom", () => {
  it("gives numbers in [0, 1)", () => {
    for (let i = 0; i < 10000; i++) {
      const r = secureRandom();
      expect(r >= 0 && r < 1).toBe(true);
    }
  });
});

/**
 * Statistical checks that every arrangement is equally likely. Each runs thousands of shuffles
 * and compares what it sees with what a fair shuffle gives, using a chi-square statistic: the
 * limits are set far out (about 1 chance in a million of a fair shuffle failing by bad luck), so
 * these only fail for a real bias.
 */
describe("the shuffle is fair", () => {
  const RUNS = 20000;
  const walls = Array.from({ length: RUNS }, () => buildWall());

  /** Chi-square of observed counts against an equal expected count in every bucket. */
  const chiSquare = (observed) => {
    const expected = observed.reduce((a, b) => a + b, 0) / observed.length;
    return observed.reduce((sum, o) => sum + (o - expected) ** 2 / expected, 0);
  };

  it("puts each kind of tile first equally often", () => {
    const first = new Array(34).fill(0);
    for (const w of walls) first[w[0]]++;
    // 33 degrees of freedom: a fair shuffle stays under 80 with probability 0.999999+.
    expect(chiSquare(first)).toBeLessThan(80);
  });

  it("puts a given tile in every position equally often", () => {
    // Where each of the four East winds (tile 27) lands, in 17 bands of 8 positions.
    const bands = new Array(17).fill(0);
    for (const w of walls) w.forEach((t, i) => t === 27 && bands[Math.floor(i / 8)]++);
    // 16 degrees of freedom: under 55 with probability 0.999999+.
    expect(chiSquare(bands)).toBeLessThan(55);
  });

  it("doesn't keep tiles next to tiles of the same kind", () => {
    // Before shuffling, each tile sits beside its 3 copies. After a fair shuffle, the chance a
    // neighbour is the same kind is 3/135. Allow 5 standard deviations either way.
    let same = 0;
    for (const w of walls) for (let i = 1; i < w.length; i++) if (w[i] === w[i - 1]) same++;
    const pairs = RUNS * 135;
    const p = 3 / 135;
    const sd = Math.sqrt(pairs * p * (1 - p));
    expect(Math.abs(same - pairs * p)).toBeLessThan(5 * sd);
  });

  it("deals each player a fair share of every suit", () => {
    // The first 13 tiles: on average 13 × 36/136 from each suit and 13 × 28/136 honors.
    const bySuit = [0, 0, 0, 0];
    for (const w of walls) for (let i = 0; i < 13; i++) bySuit[Math.min(3, Math.floor(w[i] / 9))]++;
    const total = RUNS * 13;
    const expected = [36, 36, 36, 28].map((n) => (total * n) / 136);
    bySuit.forEach((o, k) => expect(Math.abs(o - expected[k]) / expected[k]).toBeLessThan(0.02));
  });
});
