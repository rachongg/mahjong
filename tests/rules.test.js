import { describe, it, expect } from "vitest";
import { isWinningHand, winShanten, groupHand } from "../src/core/rules.js";
import { counts } from "../src/core/tiles.js";
import { Game } from "../src/game/Game.js";
import { HUMAN, Phase } from "../src/game/config.js";
import { parse, seededRandom, fakeScheduler } from "./helpers.js";

const c = (n) => counts(parse(n));
const pung = (n) => ({ type: "pung", tiles: parse(n) });
const chow = (n) => ({ type: "chow", tiles: parse(n) });
const wins = (hand, melds = []) => isWinningHand(c(hand), melds);

describe("winning: 4 sets and a pair", () => {
  it("wins with pungs in any mix of suits and honors", () => {
    expect(wins("111m 555p 999s 222z 77z")).toBe(true);
    expect(wins("111m 555p 999s 222z 77m")).toBe(true);
  });

  it("wins with Chows when the hand is one suit, honors allowed", () => {
    expect(wins("123m 456m 789m 111m 55m")).toBe(true);
    expect(wins("123p 345p 777p 111z 55z")).toBe(true);
    expect(wins("234s 666s 789s 777z 22s")).toBe(true);
  });

  it("doesn't win with Chows in more than one suit", () => {
    expect(wins("123m 456p 789s 111z 55p")).toBe(false);
    expect(wins("234p 789s 567m 678p 55s")).toBe(false); // the hand from the bug report
    expect(wins("123m 456m 789m 111p 55m")).toBe(false); // a pung in another suit counts too
    expect(wins("123m 456m 789m 111z 55p")).toBe(false); // so does the pair
  });

  it("counts claimed sets too", () => {
    expect(wins("456p 789p 55p", [chow("123p"), pung("777z")])).toBe(true);
    expect(wins("456m 789s 55m", [chow("123p"), pung("777z")])).toBe(false);
    expect(wins("777s 55z", [pung("111m"), pung("555p"), { type: "kong", tiles: parse("2222z") }])).toBe(true);
  });

  it("doesn't win without 4 sets and a pair", () => {
    expect(wins("11m 33m 55p 77p 99s 11z 22z")).toBe(false); // seven pairs
    expect(wins("19m 19p 19s 1234567z 9s")).toBe(false); // thirteen orphans
    expect(wins("123m 456m 789m 11z 23z")).toBe(false); // honors can't make a run
  });

  it("counts how far a hand is from winning", () => {
    expect(winShanten(c("123p 456p 789p 111z 5p"), [])).toBe(0);
    expect(winShanten(c("123p 456p 789p 11z 5p 9m"), [])).toBe(1);
    // Mixed-suit runs aren't ready: the off-suit run has to be replaced.
    expect(winShanten(c("123m 456p 789p 111z 5p"), [])).toBeGreaterThan(0);
    // Once a Chow is declared, only that suit (and honors) can finish the hand.
    expect(winShanten(c("111m 222m 33m 4p"), [chow("123p")])).toBeGreaterThan(0);
  });
});

describe("kongs are shown as soon as you draw the fourth tile", () => {
  function game() {
    const timers = fakeScheduler();
    const g = new Game({ schedule: timers.schedule, random: seededRandom(5) });
    g.newGame();
    return g;
  }

  it("for four of a kind in your hand", () => {
    const g = game();
    const five = parse("5p")[0];
    g.seats[HUMAN].hand = parse("555p 19m 19s 1234z 9p");
    g.wall.unshift(five);
    const wallBefore = g.wall.length;
    g.drawTile(HUMAN, false);
    const s = g.seats[HUMAN];
    expect(s.melds).toEqual([{ type: "kong", tiles: [five, five, five, five], concealed: true }]);
    expect(s.hand).toHaveLength(14 - 4); // 13 + drawn − 4 + the extra draw
    expect(g.wall.length).toBe(wallBefore - 2); // the tile, then the replacement
    expect(g.isTurnOf(HUMAN)).toBe(true);
    expect(g.callout?.text).toBe("Kong!");
  });

  it("for the fourth tile of a pung you claimed", () => {
    const g = game();
    const red = parse("5z")[0];
    g.seats[HUMAN].melds = [{ type: "pung", tiles: [red, red, red], concealed: false }];
    g.seats[HUMAN].hand = parse("19m 19s 1234z 9p 1p");
    g.wall.unshift(red);
    g.drawTile(HUMAN, false);
    expect(g.seats[HUMAN].melds[0]).toMatchObject({ type: "kong", tiles: [red, red, red, red] });
    expect(g.phase).toBe(Phase.DISCARD);
  });

  it("but not when the tile drawn wins the hand", () => {
    const g = game();
    // Four 1 Characters, but with the 9 drawn they're needed as 111 + 123 for a win.
    g.seats[HUMAN].hand = parse("1111m 23m 456m 789m 9m");
    g.wall.unshift(parse("9m")[0]);
    g.drawTile(HUMAN, false);
    expect(g.canSelfDraw(HUMAN)).toBe(true);
    expect(g.seats[HUMAN].melds).toEqual([]);
  });
});

describe("claims", () => {
  function seatOneWith(hand, melds = []) {
    const g = new Game({ schedule: fakeScheduler().schedule, random: seededRandom(2) });
    g.newGame();
    g.seats[1].hand = parse(hand);
    g.seats[1].melds = melds;
    return g;
  }

  it("offers a Pung of anyone's discard, in any suit", () => {
    const g = seatOneWith("55m 55p 77z 66s 34m 1z", []);
    expect(g.claimOptions(1, parse("5p")[0], 2)).toMatchObject({ pung: true });
    expect(g.claimOptions(1, parse("6s")[0], 0)).toMatchObject({ pung: true });
    expect(g.claimOptions(1, parse("7z")[0], 3)).toMatchObject({ pung: true });
  });

  it("after a Chow, offers a Pung only in that suit or honors", () => {
    const g = seatOneWith("55m 55p 77z 66s 34m", [{ type: "chow", tiles: parse("123m"), concealed: false }]);
    expect(g.claimOptions(1, parse("5m")[0], 2)).toMatchObject({ pung: true });
    expect(g.claimOptions(1, parse("7z")[0], 3)).toMatchObject({ pung: true });
    expect(g.claimOptions(1, parse("5p")[0], 2)).toMatchObject({ pung: false });
  });

  it("offers a Chow only from the player before you", () => {
    const g = seatOneWith("45p 34m 99s", [{ type: "pung", tiles: parse("777p"), concealed: false }]);
    expect(g.claimOptions(1, parse("6p")[0], 0).chows).toEqual([parse("45p")]);
    expect(g.claimOptions(1, parse("6p")[0], 2).chows).toEqual([]);
  });
});

describe("groupHand", () => {
  const g = (n) => groupHand(parse(n));
  it("splits a winning hand into sets of 3 and a pair", () => {
    expect(g("123m 456m 789m 111z 55m")).toEqual([
      parse("123m"),
      parse("456m"),
      parse("789m"),
      parse("111z"),
      parse("55m"),
    ]);
  });
  it("shows an all-pungs hand as pungs", () => {
    expect(g("111m 222m 333m 777p 44s")).toEqual([
      parse("111m"),
      parse("222m"),
      parse("333m"),
      parse("777p"),
      parse("44s"),
    ]);
  });
  it("works with sets already claimed", () => {
    expect(g("345s 99s")).toEqual([parse("345s"), parse("99s")]);
  });
  it("gives null for tiles that don't split into sets", () => {
    expect(g("19m 19p 19s 1234567z 1m")).toBeNull();
  });
});
