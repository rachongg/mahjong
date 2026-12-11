import { describe, it, expect } from "vitest";
import { isWinningHand, winShanten, shantenAllPungs, shantenOneSuit, groupHand, COMPLETE } from "../src/core/rules.js";
import { counts } from "../src/core/tiles.js";
import { Game } from "../src/game/Game.js";
import { HUMAN, Phase } from "../src/game/config.js";
import { parse, seededRandom, fakeScheduler } from "./helpers.js";

const c = (n) => counts(parse(n));
const pung = (n) => ({ type: "pung", tiles: parse(n) });
const chow = (n) => ({ type: "chow", tiles: parse(n) });
const wins = (hand, melds = []) => isWinningHand(c(hand), melds);

describe("one suit (a hand with a run)", () => {
  it("wins when every tile is in the run's suit", () => {
    expect(wins("123m 456m 789m 111m 55m")).toBe(true);
    expect(wins("234p 234p 567p 999p 11p")).toBe(true);
  });

  it("doesn't win with a run and anything from another suit", () => {
    expect(wins("123m 456m 789m 111p 55m")).toBe(false); // the pung is in another suit
    expect(wins("123m 456m 789m 111m 55s")).toBe(false); // so is the pair
    expect(wins("123m 456p 789s 111z 55z")).toBe(false); // runs in different suits
  });

  it("lets honors go with any suit: a pung of them, or the pair", () => {
    expect(wins("123m 456m 789m 111z 55m")).toBe(true); // a pung of East winds
    expect(wins("123p 456p 789p 111p 77z")).toBe(true); // a pair of white dragons
    expect(wins("123s 456s 555z 666z 77z")).toBe(true); // lots of honors
    expect(wins("456m 789m 55m", [chow("123m"), pung("777z")])).toBe(true); // claimed honor pung
    expect(wins("123m 456m 789m 11z 23z")).toBe(false); // honors can't make a run
  });

  it("counts claimed sets too", () => {
    expect(wins("456m 789m 111m 55m", [chow("123m")])).toBe(true);
    expect(wins("456m 789m 111m 55m", [chow("123p")])).toBe(false);
    expect(wins("456m 789m 111m 55m", [pung("777s")])).toBe(false);
  });
});

describe("all pungs", () => {
  it("wins with four pungs and a pair in any mix of suits and honors", () => {
    expect(wins("111m 555p 999s 222z 77z")).toBe(true);
    expect(wins("777s 55z", [pung("111m"), pung("555p"), { type: "kong", tiles: parse("2222z") }])).toBe(true);
  });

  it("doesn't win with a claimed run in the hand", () => {
    expect(wins("111m 555p 999s 77z", [chow("123s")])).toBe(false);
    expect(shantenAllPungs(c("111m"), [chow("123s")])).toBeGreaterThan(8);
  });

  it("counts how far a hand is from all pungs", () => {
    expect(shantenAllPungs(c("111m 555p 999s 222z 7z"), [])).toBe(0);
    expect(shantenAllPungs(c("111m 555p 999s 22z 77z"), [])).toBe(0);
    expect(shantenAllPungs(c("111m 555p 99s 22z 77z 1s"), [])).toBe(1);
  });
});

describe("thirteen orphans (191919)", () => {
  it("wins with every 1, 9, wind and dragon plus a match", () => {
    expect(wins("19m 19p 19s 1234567z 9s")).toBe(true);
    expect(wins("19m 19p 19s 1234567z 7z")).toBe(true);
  });
  it("only with nothing claimed", () => {
    expect(winShanten(c("19m 19p 19s 1234z"), [pung("555z")])).toBeGreaterThan(COMPLETE);
  });
});

describe("hands that no longer win", () => {
  it("seven pairs", () => {
    expect(wins("11m 33m 55p 77p 99s 11z 22z")).toBe(false);
  });
  it("runs across suits", () => {
    expect(wins("123m 456p 789s 123m 55p")).toBe(false);
  });
});

describe("one-suit distance", () => {
  it("counts the off-suit tiles that have to go", () => {
    expect(shantenOneSuit(c("123m 456m 789m 11m 56m"), [])).toBe(0);
    expect(shantenOneSuit(c("123m 456m 789m 11m 5m 1p"), [])).toBe(1);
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
    // Four 1 Characters, but with the 9 drawn they're needed as 111 + 123 for a one-suit win.
    g.seats[HUMAN].hand = parse("1111m 23m 456m 789m 9m");
    g.wall.unshift(parse("9m")[0]);
    g.drawTile(HUMAN, false);
    expect(g.canSelfDraw(HUMAN)).toBe(true);
    expect(g.seats[HUMAN].melds).toEqual([]);
  });
});

describe("claims once a Chow is down", () => {
  function seatOneWith(hand, melds) {
    const g = new Game({ schedule: fakeScheduler().schedule, random: seededRandom(2) });
    g.newGame();
    g.seats[1].hand = parse(hand);
    g.seats[1].melds = melds;
    return g;
  }
  const chowDown = [{ type: "chow", tiles: parse("123m"), concealed: false }];

  it("offers only sets in the Chow's suit", () => {
    const g = seatOneWith("55m 55p 77z 66s 34m", chowDown);
    // Seat 1 sits after seat 0, so could normally chow seat 0's discards.
    expect(g.claimOptions(1, parse("5m")[0], 0)).toMatchObject({ pung: true });
    expect(g.claimOptions(1, parse("2m")[0], 0).chows).toEqual([parse("34m")]);
    expect(g.claimOptions(1, parse("5p")[0], 0)).toMatchObject({ pung: false, kong: false });
    expect(g.claimOptions(1, parse("7z")[0], 0)).toMatchObject({ pung: true }); // honors go with any suit
    expect(g.claimOptions(1, parse("5s")[0], 0).chows).toEqual([]);
  });

  it("offers a Chow only when every set already down is in its suit", () => {
    const g = seatOneWith("45p 34m 99s", [{ type: "pung", tiles: parse("777s"), concealed: false }]);
    expect(g.claimOptions(1, parse("6p")[0], 0).chows).toEqual([]);
    expect(g.claimOptions(1, parse("9s")[0], 0).pung).toBe(true); // pungs still fine
  });

  it("still offers a Chow when the only set down is of honors", () => {
    const g = seatOneWith("45p 34m 99s", [{ type: "pung", tiles: parse("777z"), concealed: false }]);
    expect(g.claimOptions(1, parse("6p")[0], 0).chows).toEqual([parse("45p")]);
  });

  it("changes nothing for a hand with no sets down", () => {
    const g = seatOneWith("45p 34m 99s", []);
    expect(g.claimOptions(1, parse("6p")[0], 0).chows).toEqual([parse("45p")]);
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
  it("gives null for Thirteen orphans", () => {
    expect(g("19m 19p 19s 1234567z 1m")).toBeNull();
  });
});
