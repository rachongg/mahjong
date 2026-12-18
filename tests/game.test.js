import { describe, it, expect } from "vitest";
import { Game } from "../src/game/Game.js";
import { Phase, HUMAN, TIMING, BOT_MISTAKES } from "../src/game/config.js";
import { chooseDiscard, chooseClaim, bestDiscard } from "../src/game/bot.js";
import { counts } from "../src/core/tiles.js";
import { winShanten } from "../src/core/rules.js";
import { parse, seededRandom, fakeScheduler } from "./helpers.js";

function makeGame(seed = 1) {
  const timers = fakeScheduler();
  const game = new Game({ schedule: timers.schedule, random: seededRandom(seed) });
  return { game, timers };
}

/** Every tile is somewhere: wall, hands, melds or the discard pile. */
function tileTotal(game) {
  let n = game.wall.length + game.discards.length;
  for (const s of game.seats) n += s.hand.length + s.melds.reduce((a, m) => a + m.tiles.length, 0);
  return n;
}

/** Play the hand to the end, letting a bot brain make the human's choices too. */
function autoplay(game, timers, maxSteps = 5000) {
  for (let step = 0; step < maxSteps && game.phase !== Phase.OVER; step++) {
    expect(tileTotal(game)).toBe(136);
    if (game.phase === Phase.CLAIM) {
      const choice = chooseClaim(game, HUMAN, game.pending[HUMAN], game.last.tile);
      if (!choice) game.answerClaim(HUMAN, "pass");
      else if (choice.type === "chow") game.answerClaim(HUMAN, "chow", game.pending[HUMAN].chows.indexOf(choice.tiles));
      else game.answerClaim(HUMAN, choice.type);
    } else if (game.isTurnOf(HUMAN)) {
      if (game.canSelfDraw(HUMAN)) game.declareSelfDraw(HUMAN);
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
    expect(game.isTurnOf(HUMAN)).toBe(true);
  });

  it("lifts a tile on the first tap and discards it on the second", () => {
    const { game } = makeGame();
    game.newGame();
    const t = game.handView(HUMAN).list[3];
    game.tapTile(HUMAN, 3);
    expect(game.seats[HUMAN].sel).toBe(3);
    game.tapTile(HUMAN, 3);
    expect(game.discards).toEqual([t]);
    expect(game.seats[HUMAN].hand).toHaveLength(13);
  });

  it("keeps the drawn tile at the end of the hand view", () => {
    const { game } = makeGame();
    game.newGame();
    const { list, drawnIdx } = game.handView(HUMAN);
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

  it("doesn't offer a claim that would leave the hand unable to win", () => {
    const { game } = makeGame();
    game.newGame();
    const pungOf = (n) => ({ type: "pung", tiles: parse(n), concealed: false });
    // The hand from the bug report: Pungs of 5 Bamboo and 1 Coin already declared, so any Chow
    // would mix suits.
    game.seats[1].hand = parse("44m 234s 3z 7z");
    game.seats[1].melds = [pungOf("555s"), pungOf("111p")];
    expect(game.claimOptions(1, parse("3s")[0], 0).chows).toEqual([]);
    // With one suit declared, a Chow in that suit is still fine, and another suit's isn't.
    game.seats[1].melds = [pungOf("555s")];
    expect(game.claimOptions(1, parse("3s")[0], 0).chows.length).toBeGreaterThan(0);
    game.seats[1].hand = parse("44m 23m 34s 3z 7z");
    expect(game.claimOptions(1, parse("4m")[0], 0).chows).toEqual([]);
    // After a Chow, a Pung in another suit can't help either; honors still can.
    game.seats[1].hand = parse("44m 22p 33z 7z");
    game.seats[1].melds = [{ type: "chow", tiles: parse("123s"), concealed: false }];
    expect(game.claimOptions(1, parse("4m")[0], 2).pung).toBe(false);
    expect(game.claimOptions(1, parse("3z")[0], 2).pung).toBe(true);
  });

  it("passes the deal unless the dealer wins or the hand is drawn", () => {
    const { game } = makeGame();
    game.newGame();
    game.result = { type: "win", winner: 2 };
    game.nextHand();
    expect(game.dealer).toBe(1);

    game.result = { type: "draw" };
    game.nextHand();
    expect(game.dealer).toBe(1);
  });

  it("passes the deal all the way around the table", () => {
    const { game } = makeGame();
    game.newGame();
    const dealers = [];
    for (let i = 0; i < 4; i++) {
      game.result = { type: "win", winner: (game.dealer + 1) % 4 };
      game.nextHand();
      dealers.push(game.dealer);
    }
    expect(dealers).toEqual([1, 2, 3, 0]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("plays a full hand to completion (seed %i)", (seed) => {
    const { game, timers } = makeGame(seed);
    const results = [];
    game.on("result", () => results.push(game.result));
    game.newGame();
    autoplay(game, timers);

    expect(game.phase).toBe(Phase.OVER);
    expect(tileTotal(game)).toBe(136);
    while (timers.runNext());
    expect(results).toHaveLength(1);
  });

  it("keeps one shared discard pile in the order tiles were thrown, minus claimed tiles", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { game, timers } = makeGame(seed);
      // A model of the pile, built by watching the engine: push on discard, pop on claim or win.
      const model = [];
      const wrap = (name, before) => {
        const orig = game[name].bind(game);
        game[name] = (...args) => {
          before(...args);
          return orig(...args);
        };
      };
      wrap("discard", (_p, t) => model.push(t));
      wrap("applyClaim", () => model.pop());
      wrap("win", (_q, from) => {
        if (from != null) model.pop();
      });
      game.newGame();
      autoplay(game, timers);
      expect(game.discards).toEqual(model);
    }
  });

  it("ignores timers from a previous hand", () => {
    const { game, timers } = makeGame();
    const changes = [];
    game.on("change", () => changes.push(game.gen));
    game.newGame();
    game.discard(HUMAN, game.handView(HUMAN).list[0]);
    game.startHand(); // abandon the hand with timers still queued
    const gen = game.gen;
    changes.length = 0;
    while (timers.size) timers.runNext();
    expect(changes.every((g) => g === gen)).toBe(true);
  });
});

describe("rearranging your hand", () => {
  function setup() {
    const { game, timers } = makeGame();
    game.newGame();
    game.seats[HUMAN].hand = parse("123m 456p 789s 1234z 5z"); // 14 tiles, last one "drawn"
    game.drawn = { seat: HUMAN, tile: parse("5z")[0] };
    return { game, timers };
  }

  it("moves a tile to a new position", () => {
    const { game } = setup();
    const before = game.handView(HUMAN).list;
    game.moveTile(HUMAN, 0, 3, before[0]);
    const after = game.handView(HUMAN).list;
    expect(after.slice(0, 4)).toEqual([before[1], before[2], before[3], before[0]]);
    expect(after).toHaveLength(14);
  });

  it("ignores a stale or out-of-range move", () => {
    const { game } = setup();
    const before = game.handView(HUMAN).list;
    game.moveTile(HUMAN, 0, 3, before[5]); // wrong expected tile
    game.moveTile(HUMAN, 0, 99);
    expect(game.handView(HUMAN).list).toEqual(before);
    expect(game.seats[HUMAN].order).toBe(null);
  });

  it("keeps your arrangement after discarding and puts new draws at the end", () => {
    const { game } = setup();
    const view = game.handView(HUMAN).list;
    game.moveTile(HUMAN, 12, 0); // North wind to the front
    const arranged = game.handView(HUMAN).list;
    expect(arranged[0]).toBe(view[12]);

    game.discard(HUMAN, arranged[1]);
    const expected = arranged.filter((_, k) => k !== 1);
    expect(game.handView(HUMAN).list).toEqual(expected);

    game.drawTile(HUMAN, false);
    const { list, drawnIdx } = game.handView(HUMAN);
    expect(drawnIdx).toBe(list.length - 1);
    expect(list[drawnIdx]).toBe(game.drawn.tile);
    expect(list.slice(0, -1)).toEqual(expected);
  });

  it("keeps the drawn tile beside the rack while you rearrange the others", () => {
    const { game } = setup();
    const drawn = game.drawn.tile;
    game.moveTile(HUMAN, 0, 5);
    game.moveTile(HUMAN, 2, 13); // past the end of the rack: stays in the rack
    const { list, drawnIdx } = game.handView(HUMAN);
    expect(drawnIdx).toBe(13);
    expect(list[13]).toBe(drawn);
    expect(list[12]).not.toBe(drawn);
  });

  it("keeps a drawn copy of a tile you've arranged apart, too", () => {
    const { game } = setup();
    game.seats[HUMAN].hand = parse("123m 456p 789s 1234z 1z");
    game.drawn = { seat: HUMAN, tile: parse("1z")[0] };
    game.moveTile(HUMAN, 9, 0); // the rack's East wind to the front
    const { list, drawnIdx } = game.handView(HUMAN);
    expect(drawnIdx).toBe(13);
    expect(list.filter((t) => t === parse("1z")[0])).toHaveLength(2);
  });

  it("lets you drag the drawn tile itself into the rack", () => {
    const { game } = setup();
    const drawn = game.drawn.tile;
    game.moveTile(HUMAN, 13, 0, drawn);
    const { list, drawnIdx } = game.handView(HUMAN);
    expect(drawnIdx).toBe(-1);
    expect(list[0]).toBe(drawn);
  });

  it("keeps the lifted tile lifted when it moves", () => {
    const { game } = setup();
    game.tapTile(HUMAN, 2);
    const lifted = game.handView(HUMAN).list[2];
    game.moveTile(HUMAN, 2, 7);
    expect(game.handView(HUMAN).list[game.seats[HUMAN].sel]).toBe(lifted);
  });

  it("can go back to sorted, and resets each hand", () => {
    const { game } = setup();
    const sorted = game.handView(HUMAN).list;
    game.moveTile(HUMAN, 0, 5);
    game.sortHand(HUMAN);
    expect(game.handView(HUMAN).list).toEqual(sorted);

    game.moveTile(HUMAN, 0, 5);
    game.startHand();
    expect(game.seats[HUMAN].order).toBe(null);
  });
});

describe("claiming a pung", () => {
  /** Tofu (seat 2) discards a 5 Coin while you hold two. */
  function offerPung() {
    const { game, timers } = makeGame();
    game.newGame();
    const fiveCoin = parse("5p")[0];
    game.seats[HUMAN].hand = parse("55p 19m 19s 1234z 9p");
    game.seats[2].hand = parse("5p 123m 456m 789m 11s 2s");
    game.drawn = null;
    game.discard(2, fiveCoin);
    return { game, timers, fiveCoin };
  }

  it("waits for you and makes the matching tiles glow", () => {
    const { game, timers, fiveCoin } = offerPung();
    expect(game.phase).toBe(Phase.CLAIM);
    expect(game.pungableTile(HUMAN)).toBe(fiveCoin);
    expect(timers.size).toBe(0); // no timer: the game waits for your choice
  });

  it("takes the pung when you tap a glowing tile", () => {
    const { game, fiveCoin } = offerPung();
    const i = game.handView(HUMAN).list.indexOf(fiveCoin);
    game.tapTile(HUMAN, i);
    const meld = game.seats[HUMAN].melds[0];
    expect(meld.type).toBe("pung");
    expect(meld.tiles).toEqual([fiveCoin, fiveCoin, fiveCoin]);
    expect(game.isTurnOf(HUMAN)).toBe(true);
    expect(game.pungableTile(HUMAN)).toBe(null);
    expect(game.discards).not.toContain(fiveCoin); // the claimed tile left the pile
  });

  it("ignores taps on other tiles", () => {
    const { game, fiveCoin } = offerPung();
    const i = game.handView(HUMAN).list.findIndex((t) => t !== fiveCoin);
    game.tapTile(HUMAN, i);
    expect(game.phase).toBe(Phase.CLAIM);
    expect(game.seats[HUMAN].melds).toEqual([]);
  });

  it("moves on when you pass", () => {
    const { game } = offerPung();
    game.answerClaim(HUMAN, "pass");
    expect(game.seats[HUMAN].melds).toEqual([]);
    expect(game.pungableTile(HUMAN)).toBe(null);
  });
});

describe("claim window", () => {
  it("pauses after every discard before play moves on", () => {
    const { game, timers } = makeGame();
    const delays = [];
    const schedule = timers.schedule;
    game.schedule = (fn, ms) => {
      delays.push(ms);
      schedule(fn, ms);
    };
    game.newGame();
    game.discard(HUMAN, game.handView(HUMAN).list[0]);
    expect(game.phase).toBe(Phase.WAIT);
    expect(delays).toContain(TIMING.claimWindow);
  });
});

describe("bots", () => {
  const NEVER = () => 0.99; // RNG that never triggers a mistake
  const ALWAYS = () => 0; // RNG that always triggers one

  function botWith(hand, random) {
    const { game } = makeGame();
    game.newGame();
    game.seats[1].hand = parse(hand);
    game.seats[1].melds = [];
    game.random = random;
    return game;
  }

  // All Characters but a stray North wind: throwing the North leaves the hand one tile from winning.
  const ONE_SUIT = "123m 456m 789m 11m 55m 4z";

  it("throw an isolated tile rather than break a set", () => {
    const game = botWith(ONE_SUIT, NEVER);
    expect(chooseDiscard(game, 1)).toBe(parse("4z")[0]);
  });

  it("sometimes throw a slightly worse tile, but never set the hand back more than a step", () => {
    const game = botWith(ONE_SUIT, ALWAYS);
    const best = bestDiscard(game, 1);
    const t = chooseDiscard(game, 1);
    expect(t).not.toBe(best.t);
    const c = counts(game.seats[1].hand);
    c[t]--;
    expect(winShanten(c, [])).toBeLessThanOrEqual(best.sh + 1);
  });

  it("always take a winning discard, even when making mistakes", () => {
    const game = botWith("123m 456p 789s 111z 5z", ALWAYS);
    expect(chooseClaim(game, 1, { ron: true, pung: false, kong: false, chows: [] }, 0)).toEqual({ type: "ron" });
  });

  it("sometimes miss a pung they would normally take", () => {
    // Three pungs, a pair of 5 Coins and two lone honors: punging the 5 Coin gets the hand ready.
    const hand = "55p 111m 444m 777s 12z";
    const fiveCoin = parse("5p")[0];
    const offer = { ron: false, pung: true, kong: false, chows: [] };
    expect(chooseClaim(botWith(hand, NEVER), 1, offer, fiveCoin)).toEqual({ type: "pung" });
    expect(chooseClaim(botWith(hand, ALWAYS), 1, offer, fiveCoin)).toBe(null);
  });

  it("make mistakes at roughly the configured rate", () => {
    const game = botWith(ONE_SUIT, seededRandom(42));
    const best = parse("4z")[0];
    let mistakes = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) if (chooseDiscard(game, 1) !== best) mistakes++;
    expect(mistakes / N).toBeGreaterThan(BOT_MISTAKES.discard - 0.05);
    expect(mistakes / N).toBeLessThan(BOT_MISTAKES.discard + 0.05);
  });
});
