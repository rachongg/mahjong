/**
 * Whole games played by four bots, checked from the outside: every Chow is three in a row in
 * one suit, and every win really is 4 sets and a pair, both in the game and as the screen
 * shows it to another player. A win with any Chow in it is one suit plus honors; a win of only
 * Pungs and Kongs can mix suits.
 */
import { test, expect } from "vitest";
import { Game } from "../src/game/Game.js";
import { groupHand } from "../src/core/rules.js";
import { suitOf } from "../src/core/tiles.js";
import { fakeScheduler, seededRandom } from "./helpers.js";

const isRun = (tiles) => {
  const [a, b, c] = [...tiles].sort((x, y) => x - y);
  return suitOf(a) < 3 && suitOf(a) === suitOf(c) && b === a + 1 && c === a + 2;
};

test("bots only ever make real Chows and real winning hands", { timeout: 60000 }, () => {
  const problems = [];
  let wins = 0;
  for (let g = 1; g <= 300; g++) {
    const timers = fakeScheduler();
    const game = new Game({ schedule: timers.schedule, random: seededRandom(g) });
    game.newGame(["A", "B", "C", "D"].map((name) => ({ name, bot: true })));
    for (let steps = 0; !game.result && steps < 5000 && timers.runNext(); steps++);

    for (const seat of game.seats)
      for (const m of seat.melds) if (m.type === "chow" && !isRun(m.tiles)) problems.push({ g, chow: m.tiles });

    const r = game.result;
    if (r?.type === "draw" || r?.winner == null) continue;
    wins++;
    const seen = game.view((r.winner + 1) % 4).seats[r.winner];
    const groups = groupHand(seen.tiles);
    if (!groups || seen.tiles.length + 3 * seen.melds.length !== 14) problems.push({ g, hand: seen.tiles });
    else for (const x of groups) if (x.length === 3 && x[0] !== x[1] && !isRun(x)) problems.push({ g, set: x });

    const all = [...seen.tiles, ...seen.melds.flatMap((m) => m.tiles)];
    const suits = new Set(all.filter((t) => suitOf(t) < 3).map(suitOf));
    const runs = seen.melds.some((m) => m.type === "chow") || groups?.some((x) => x.length === 3 && x[0] !== x[1]);
    if (runs && suits.size > 1) problems.push({ g, mixedSuitsWithChow: all });
  }
  expect(problems).toEqual([]);
  expect(wins).toBeGreaterThan(150);
});
