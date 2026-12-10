import { describe, it, expect } from "vitest";
import { buildWall } from "../src/core/wall.js";
import { counts } from "../src/core/tiles.js";
import { seededRandom } from "./helpers.js";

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
});
