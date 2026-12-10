import { describe, it, expect } from "vitest";
import { evaluateWin, handValue, payments } from "../src/core/scoring.js";
import { parse } from "./helpers.js";

const ctx = (hand, extra = {}) => ({
  hand: parse(hand),
  melds: [],
  selfDrawn: false,
  seatWind: 1, // South
  roundWind: 0, // East
  afterKong: false,
  lastTile: false,
  ...extra,
});
const fanNames = (ev) => ev.fans.map(([n]) => n);

describe("evaluateWin", () => {
  it("scores a concealed all-chows hand", () => {
    const ev = evaluateWin(ctx("123m 456m 789p 234s 99s"));
    expect(fanNames(ev)).toEqual(["Concealed hand", "All chows"]);
    expect(ev.total).toBe(2);
  });

  it("adds self-drawn and kong-replacement fan", () => {
    const ev = evaluateWin(ctx("123m 456m 789p 234s 99s", { selfDrawn: true, afterKong: true }));
    expect(fanNames(ev)).toContain("Self-drawn");
    expect(fanNames(ev)).toContain("Win on a kong tile");
  });

  it("picks the highest-scoring decomposition", () => {
    // Read as pungs this is All pungs (3); as chows it is All chows (1).
    const ev = evaluateWin(ctx("111222333m 444p 99s"));
    expect(fanNames(ev)).toContain("All pungs");
  });

  it("scores flushes", () => {
    expect(fanNames(evaluateWin(ctx("123m 456m 789m 111m 99m")))).toContain("Full flush");
    expect(fanNames(evaluateWin(ctx("123m 456m 789m 111z 55z")))).toContain("Half flush");
  });

  it("scores dragons and winds", () => {
    const big = evaluateWin(ctx("555z 666z 777z 123m 99m"));
    expect(fanNames(big)).toContain("Big three dragons");

    const small = evaluateWin(ctx("555z 666z 77z 123m 456p 789s"));
    expect(fanNames(small)).toContain("Small three dragons");

    const winds = evaluateWin(ctx("111z 222z 123m 456p 99s"));
    expect(fanNames(winds)).toContain("Round wind (East)");
    expect(fanNames(winds)).toContain("Seat wind (South)");
  });

  it("scores special hands", () => {
    expect(evaluateWin(ctx("19m 19p 19s 1234567z 9s")).total).toBe(13);
    expect(fanNames(evaluateWin(ctx("11m 33m 55p 77p 99s 11z 22z")))).toContain("Seven pairs");
  });

  it("caps total fan at 13", () => {
    const ev = evaluateWin(ctx("111z 222z 333z 555z 66z", { selfDrawn: true }));
    expect(ev.total).toBe(13);
  });

  it("falls back to a chicken hand", () => {
    const melds = [{ type: "pung", tiles: [0, 0, 0], concealed: false }];
    const ev = evaluateWin(ctx("456p 789s 123s 55p", { melds }));
    expect(ev.fans).toEqual([["Chicken hand (no bonuses)", 0]]);
    expect(ev.total).toBe(0);
  });
});

describe("payments", () => {
  it("values hands as 4 × 2^fan, capped at 7 fan", () => {
    expect(handValue(0)).toBe(4);
    expect(handValue(3)).toBe(32);
    expect(handValue(7)).toBe(512);
    expect(handValue(13)).toBe(512);
  });

  it("self-drawn: everyone pays the winner", () => {
    expect(payments(2, null, 32)).toEqual([-32, -32, 96, -32]);
  });

  it("on a discard: the discarder pays double", () => {
    expect(payments(2, 0, 32)).toEqual([-64, 0, 64, 0]);
  });

  it("is zero-sum", () => {
    for (const d of [payments(1, null, 64), payments(3, 1, 64)]) {
      expect(d.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});
