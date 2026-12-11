import { describe, it, expect } from "vitest";
import { bestTileSize, MAX_TILE, MIN_TILE } from "../src/ui/pileLayout.js";

const fits = (n, width, height, { d, cols }) =>
  cols * (d + 1) - 1 <= width && Math.ceil(n / cols) * ((d * 4) / 3 + 1) - 1 <= height;

describe("bestTileSize", () => {
  it("uses the biggest size when there's plenty of room", () => {
    expect(bestTileSize(24, 2000, 1000)).toMatchObject({ d: MAX_TILE, fits: true });
  });

  it("always fits the tiles in the box when it can", () => {
    for (const [n, w, h] of [
      [24, 600, 400],
      [60, 900, 500],
      [84, 1000, 600],
    ]) {
      const size = bestTileSize(n, w, h);
      expect(size.fits).toBe(true);
      expect(fits(n, w, h, size)).toBe(true);
    }
  });

  it("shrinks tiles as the pile grows", () => {
    const sizes = [24, 40, 60, 84].map((n) => bestTileSize(n, 700, 450).d);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(sizes[0]).toBeGreaterThan(sizes[3]);
  });

  it("never goes below the minimum size; reports that the pile must scroll instead", () => {
    const size = bestTileSize(84, 220, 300);
    expect(size.d).toBe(MIN_TILE);
    expect(size.fits).toBe(false);
    expect(size.cols).toBe(Math.floor(221 / (MIN_TILE + 1)));
  });
});
