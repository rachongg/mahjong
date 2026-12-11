import { describe, it, expect } from "vitest";
import { Game } from "../src/game/Game.js";
import { Phase, HUMAN } from "../src/game/config.js";
import { parse, seededRandom, fakeScheduler } from "./helpers.js";

/** You have claimed four sets, so your hand is down to a single tile: a 7 Bamboo. */
function fourSetsDown() {
  const timers = fakeScheduler();
  const game = new Game({ schedule: timers.schedule, random: seededRandom(3) });
  game.newGame();
  const meld = (n) => ({ type: "pung", tiles: parse(n), concealed: false });
  game.seats[HUMAN].melds = [meld("111m"), meld("555p"), meld("999s"), meld("222z")];
  game.seats[HUMAN].hand = parse("7s");
  game.drawn = null;
  return { game, timers, sevenBamboo: parse("7s")[0] };
}

/** Run scheduled jobs until the hand ends (or nothing is left to run). */
function runUntilOver(game, timers) {
  for (let i = 0; i < 50 && game.phase !== Phase.OVER && timers.runNext(); i++);
}

describe("winning with your last two tiles as a pair", () => {
  it("wins straight away when you draw the matching tile, without being asked to discard", () => {
    const { game, sevenBamboo } = fourSetsDown();
    game.wall.unshift(sevenBamboo);
    game.drawTile(HUMAN, false);
    expect(game.seats[HUMAN].hand).toEqual([sevenBamboo, sevenBamboo]);
    expect(game.phase).toBe(Phase.OVER);
    expect(game.result).toMatchObject({ type: "win", winner: HUMAN, from: null });
  });

  it("wins straight away when someone else throws the matching tile, without a claim prompt", () => {
    const { game, timers, sevenBamboo } = fourSetsDown();
    game.seats[2].hand.push(sevenBamboo);
    game.discard(2, sevenBamboo);
    expect(game.pending[HUMAN].ron).toBe(true);
    expect(game.awaitingClaim(HUMAN)).toBe(false);
    runUntilOver(game, timers);
    expect(game.result).toMatchObject({ type: "win", winner: HUMAN, from: 2 });
  });

  it("wins on a completed hand even when a Pung of the tile was also possible", () => {
    const { game, timers } = fourSetsDown();
    // Three sets down; in hand a pair of 4 Coins and a pair of 7 Bamboo. A 7 Bamboo completes it.
    game.seats[HUMAN].melds.pop();
    game.seats[HUMAN].hand = parse("44p 77s");
    const sevenBamboo = parse("7s")[0];
    game.seats[3].hand.push(sevenBamboo);
    game.discard(3, sevenBamboo);
    expect(game.pending[HUMAN]).toMatchObject({ ron: true, pung: true });
    expect(game.awaitingClaim(HUMAN)).toBe(false);
    runUntilOver(game, timers);
    expect(game.result).toMatchObject({ type: "win", winner: HUMAN, from: 3 });
  });

  it("wins with a pair of honors too", () => {
    const { game } = fourSetsDown();
    const red = parse("5z")[0];
    game.seats[HUMAN].hand = [red];
    game.seats[1].hand.push(red);
    game.discard(1, red);
    expect(game.pending[HUMAN].ron).toBe(true);
  });

  it("does not win when the last two tiles don't match", () => {
    const { game } = fourSetsDown();
    game.wall.unshift(parse("8s")[0]);
    game.drawTile(HUMAN, false);
    expect(game.canSelfDraw(HUMAN)).toBe(false);
  });
});
