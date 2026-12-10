/**
 * Scoring a winning hand in fan, and turning fan into point transfers. Pure functions.
 */
import { counts, suitOf, isDragon, tileName, windTile, WIND_EN } from "./tiles.js";
import { decompositions, shantenSevenPairs, shantenThirteenOrphans, COMPLETE } from "./shanten.js";

export const FAN_LIMIT = 13;
/** Fan above this no longer increases the payout. */
export const PAYOUT_FAN_CAP = 7;
export const BASE_POINTS = 4;

/**
 * @typedef {{ type: "pung" | "kong" | "chow", tiles: number[], concealed: boolean }} Meld
 * @typedef {[name: string, fan: number]} Fan
 * @typedef {{ fans: Fan[], total: number }} Evaluation
 *
 * @typedef {object} WinContext
 * @property {number[]} hand        concealed tiles, including the winning tile
 * @property {Meld[]} melds
 * @property {boolean} selfDrawn
 * @property {number} seatWind      0–3
 * @property {number} roundWind     0–3
 * @property {boolean} afterKong    the winning tile was the replacement draw after a kong
 * @property {boolean} lastTile     the wall is empty
 */

const sumFan = (fans) => fans.reduce((a, [, f]) => a + f, 0);

/**
 * Score a complete hand, choosing the decomposition worth the most fan.
 * @param {WinContext} ctx
 * @returns {Evaluation}
 */
export function evaluateWin({ hand, melds, selfDrawn, seatWind, roundWind, afterKong, lastTile }) {
  const c = counts(hand);
  const all = hand.concat(...melds.map((m) => m.tiles));

  if (!melds.length && shantenThirteenOrphans(c) === COMPLETE) {
    return { fans: [["Thirteen orphans", 13]], total: 13 };
  }

  const swind = windTile(seatWind);
  const pwind = windTile(roundWind);

  /** @type {Fan[]} fan that applies whatever the decomposition */
  const common = [];
  if (selfDrawn) common.push(["Self-drawn", 1]);
  if (melds.every((m) => m.concealed)) common.push(["Concealed hand", 1]);
  if (selfDrawn && afterKong) common.push(["Win on a kong tile", 1]);
  if (lastTile) common.push(["Last tile of the wall", 1]);

  const suits = new Set(all.map(suitOf));
  const hasHonors = suits.delete(3);
  if (!suits.size) common.push(["All honors", 10]);
  else if (suits.size === 1) common.push(hasHonors ? ["Half flush", 3] : ["Full flush", 7]);

  /** @type {Fan[][]} */
  const options = [];
  if (!melds.length && shantenSevenPairs(c) === COMPLETE) options.push([...common, ["Seven pairs", 4]]);

  for (const d of decompositions(c)) {
    const sets = d.sets.concat(melds.map((m) => ({ type: m.type === "chow" ? "chow" : "pung", t: m.tiles[0] })));
    const f = [...common];
    const pungs = sets.filter((x) => x.type === "pung");
    const valuablePair = isDragon(d.pair) || d.pair === swind || d.pair === pwind;

    if (pungs.length === 4) f.push(["All pungs", 3]);
    if (!pungs.length && !valuablePair) f.push(["All chows", 1]);

    const dragons = pungs.filter((x) => isDragon(x.t));
    if (dragons.length === 3) {
      f.push(["Big three dragons", 8]);
    } else {
      if (dragons.length === 2 && isDragon(d.pair)) f.push(["Small three dragons", 3]);
      for (const x of dragons) f.push([`${tileName(x.t)} pung`, 1]);
    }
    if (pungs.some((x) => x.t === swind)) f.push([`Seat wind (${WIND_EN[seatWind]})`, 1]);
    if (pungs.some((x) => x.t === pwind)) f.push([`Round wind (${WIND_EN[roundWind]})`, 1]);
    options.push(f);
  }

  let best = options[0] || common;
  for (const f of options) if (sumFan(f) > sumFan(best)) best = f;
  if (!best.length) best = [["Chicken hand (no bonuses)", 0]];
  return { fans: best, total: Math.min(FAN_LIMIT, sumFan(best)) };
}

/** Base value of a hand: 4 × 2^fan, capped. */
export const handValue = (fan) => BASE_POINTS * 2 ** Math.min(fan, PAYOUT_FAN_CAP);

/**
 * Point changes for each seat. Self-drawn: everyone pays the value.
 * On a discard: the discarder pays double.
 * @param {number} winner
 * @param {number | null} from discarder, or null when self-drawn
 * @param {number} value
 * @param {number} [players]
 */
export function payments(winner, from, value, players = 4) {
  const deltas = new Array(players).fill(0);
  if (from == null) {
    for (let i = 0; i < players; i++) {
      if (i === winner) continue;
      deltas[i] -= value;
      deltas[winner] += value;
    }
  } else {
    deltas[from] -= 2 * value;
    deltas[winner] += 2 * value;
  }
  return deltas;
}
