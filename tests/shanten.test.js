import { describe, it, expect } from "vitest";
import { shanten, decompositions, shantenSevenPairs, shantenThirteenOrphans, COMPLETE } from "../src/core/shanten.js";
import { counts } from "../src/core/tiles.js";
import { parse } from "./helpers.js";

const sh = (n, melds = 0) => shanten(counts(parse(n)), melds);

describe("shanten", () => {
  it("recognises complete regular hands", () => {
    expect(sh("123m 456p 789s 111z 55z")).toBe(COMPLETE);
    expect(sh("111m 222m 333m 444m 55m")).toBe(COMPLETE);
  });

  it("counts tiles away from ready", () => {
    expect(sh("123m 456p 789s 111z 5z")).toBe(0); // waiting on 5z
    expect(sh("123m 456p 789s 11z 57z")).toBe(1);
  });

  it("accounts for declared melds", () => {
    // One meld declared: 10 concealed tiles + 1 drawn = 11.
    expect(sh("456p 789s 111z 55z", 1)).toBe(COMPLETE);
    expect(sh("456p 789s 111z 5z", 1)).toBe(0);
  });

  it("recognises seven pairs and thirteen orphans", () => {
    const sevenPairs = counts(parse("11m 33m 55p 77p 99s 11z 22z"));
    expect(shantenSevenPairs(sevenPairs)).toBe(COMPLETE);
    expect(shanten(sevenPairs, 0)).toBe(COMPLETE);

    const orphans = counts(parse("19m 19p 19s 1234567z 1m"));
    expect(shantenThirteenOrphans(orphans)).toBe(COMPLETE);
    expect(shanten(orphans, 0)).toBe(COMPLETE);
  });

  it("special hands do not count once a meld is declared", () => {
    expect(shanten(counts(parse("11m 33m 55p 77p 99s 11z")), 1)).toBeGreaterThan(COMPLETE);
  });
});

describe("decompositions", () => {
  it("finds every way to read an ambiguous hand", () => {
    // 111222333m can be three pungs or three chows.
    const ds = decompositions(counts(parse("111222333m 789p 55z")));
    const kinds = ds.map((d) =>
      d.sets
        .map((s) => s.type)
        .sort()
        .join(","),
    );
    expect(kinds).toContain("chow,pung,pung,pung");
    expect(kinds).toContain("chow,chow,chow,chow");
    expect(ds.every((d) => d.pair === 31)).toBe(true);
  });

  it("returns nothing for an incomplete hand", () => {
    expect(decompositions(counts(parse("123m 456p 789s 11z 57z")))).toEqual([]);
  });
});
