import { describe, it, expect } from "vitest";
import { Game } from "../src/game/Game.js";
import { Phase, HUMAN, START_POINTS } from "../src/game/config.js";
import { chooseDiscard, chooseClaim } from "../src/game/bot.js";
import { parse, seededRandom, fakeScheduler } from "./helpers.js";

function makeGame(seed = 1) {
  const timers = fakeScheduler();
  const game = new Game({ schedule: timers.schedule, random: seededRandom(seed) });
  return { game, timers };
}

/** Every tile is somewhere: wall, hands, melds or discards. */
function tileTotal(game) {
  let n = game.wall.length;
  for (const s of game.seats) n += s.hand.length + s.discards.length + s.melds.reduce((a, m) => a + m.tiles.length, 0);
  return n;
}

/** Play the hand to the end, letting a bot brain make the human's choices too. */
function autoplay(game, timers, maxSteps = 5000) {
  for (let step = 0; step < maxSteps && game.phase !== Phase.OVER; step++) {
    expect(tileTotal(game)).toBe(136);
    if (game.phase === Phase.CLAIM) {
      const choice = chooseClaim(game, HUMAN, game.pending[HUMAN], game.last.tile);
      if (!choice) game.answerClaim("pass");
      else if (choice.type === "chow") game.answerClaim("chow", game.pending[HUMAN].chows.indexOf(choice.tiles));
      else game.answerClaim(choice.type);
    } else if (game.isHumanTurn()) {
      if (game.canSelfDraw(HUMAN)) game.declareSelfDraw();
      else game.discard(HUMAN, chooseDiscard(game, HUMAN));
    } else if (!timers.runNext()) {
      throw new Error(`Stuck in phase ${game.phase}`);
    }
  }
}

describe("Game", () => {
  it("deals 13 tiles each and gives the dealer a 14th", () => {
    const { game } = makeGame();
    game.newGame();
    expect(game.seats.map((s) => s.hand.length)).toEqual([14, 13, 13, 13]);
    expect(game.wall).toHaveLength(136 - 53);
    expect(game.phase).toBe(Phase.DISCARD);
    expect(game.isHumanTurn()).toBe(true);
  });

  it("lifts a tile on the first tap and discards it on the second", () => {
    const { game } = makeGame();
    game.newGame();
    const t = game.handView().list[3];
    game.tapTile(3);
    expect(game.sel).toBe(3);
    game.tapTile(3);
    expect(game.seats[HUMAN].discards).toEqual([t]);
    expect(game.seats[HUMAN].hand).toHaveLength(13);
  });

  it("keeps the drawn tile at the end of the hand view", () => {
    const { game } = makeGame();
    game.newGame();
    const { list, drawnIdx } = game.handView();
    expect(drawnIdx).toBe(13);
    expect(list[drawnIdx]).toBe(game.drawn.tile);
  });

  it("offers pung, kong and chow on the right discards", () => {
    const { game } = makeGame();
    game.newGame();
    game.seats[1].hand = parse("55m 345p 1z");
    // Seat 1 is next after seat 0, so may chow.
    expect(game.claimOptions(1, 14 /* 6p */, 0).chows).toEqual([[12, 13]]);
    expect(game.claimOptions(1, 4 /* 5m */, 0).pung).toBe(true);
    expect(game.claimOptions(1, 4, 0).kong).toBe(false);
    expect(game.claimOptions(1, 11 /* 3p */, 0).chows).toContainEqual([12, 13]);
    // Seat 1 may not chow a discard from seat 2.
    expect(game.claimOptions(1, 11, 2).chows).toEqual([]);
  });

  it("passes the deal unless the dealer wins or the hand is drawn", () => {
    const { game } = makeGame();
    game.newGame();
    game.result = { type: "win", winner: 2, deltas: [0, 0, 0, 0] };
    game.nextHand();
    expect(game.dealer).toBe(1);

    game.result = { type: "draw", deltas: [0, 0, 0, 0] };
    game.nextHand();
    expect(game.dealer).toBe(1);
  });

  it("advances the round wind after four dealers", () => {
    const { game } = makeGame();
    game.newGame();
    for (let i = 0; i < 4; i++) {
      game.result = { type: "win", winner: (game.dealer + 1) % 4, deltas: [0, 0, 0, 0] };
      game.nextHand();
    }
    expect(game.prevailing).toBe(1);
    expect(game.dealer).toBe(0);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("plays a full hand to completion (seed %i)", (seed) => {
    const { game, timers } = makeGame(seed);
    const results = [];
    game.on("result", () => results.push(game.result));
    game.newGame();
    autoplay(game, timers);

    expect(game.phase).toBe(Phase.OVER);
    expect(tileTotal(game)).toBe(136);
    const total = game.seats.reduce((a, s) => a + s.score, 0);
    expect(total).toBe(4 * START_POINTS);
    while (timers.runNext());
    expect(results).toHaveLength(1);
  });

  it("ignores timers from a previous hand", () => {
    const { game, timers } = makeGame();
    const changes = [];
    game.on("change", () => changes.push(game.gen));
    game.newGame();
    game.discard(HUMAN, game.handView().list[0]);
    game.startHand(); // abandon the hand with timers still queued
    const gen = game.gen;
    changes.length = 0;
    while (timers.size) timers.runNext();
    expect(changes.every((g) => g === gen)).toBe(true);
  });
});

describe("bots", () => {
  it("throw an isolated tile rather than break a set", () => {
    const { game } = makeGame();
    game.newGame();
    game.seats[1].hand = parse("123m 456p 789s 111z 5s 4z");
    game.seats[1].melds = [];
    expect(chooseDiscard(game, 1)).toBe(parse("4z")[0]);
  });

  it("always take a winning discard", () => {
    const { game } = makeGame();
    game.newGame();
    expect(chooseClaim(game, 1, { ron: true, pung: false, kong: false, chows: [] }, 0)).toEqual({ type: "ron" });
  });
});
