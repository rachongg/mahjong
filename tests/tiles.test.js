import { describe, it, expect } from "vitest";
import { tileName, suitOf, isTermOrHonor, counts, removeTile } from "../src/core/tiles.js";
import { parse } from "./helpers.js";

describe("tiles", () => {
  it("names every kind of tile", () => {
    expect(tileName(0)).toBe("1 Character");
    expect(tileName(13)).toBe("5 Coin");
    expect(tileName(26)).toBe("9 Bamboo");
    expect(tileName(27)).toBe("East Wind");
    expect(tileName(30)).toBe("North Wind");
    expect(tileName(31)).toBe("Red Dragon");
    expect(tileName(33)).toBe("White Dragon");
  });

  it("classifies suits and terminals", () => {
    expect(parse("1m9p5s1z").map(suitOf)).toEqual([0, 1, 2, 3]);
    expect(parse("1m9p5s1z").map(isTermOrHonor)).toEqual([true, true, false, true]);
  });

  it("counts tiles", () => {
    const c = counts(parse("112m"));
    expect(c).toHaveLength(34);
    expect(c[0]).toBe(2);
    expect(c[1]).toBe(1);
  });

  it("removeTile removes one copy and throws when missing", () => {
    const h = parse("112m");
    removeTile(h, 0);
    expect(h).toEqual(parse("12m"));
    expect(() => removeTile(h, 5)).toThrow();
  });
});
