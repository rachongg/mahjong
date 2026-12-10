/**
 * The game engine: state and rules for one table of four. It knows nothing about the DOM;
 * the UI subscribes to events and calls the public action methods.
 *
 * Events:
 *   "change"    state changed, re-render
 *   "handstart" a new hand was dealt
 *   "result"    a hand ended and the result should be shown
 */
import { counts, removeTile, byTile, FIRST_HONOR, rankOf, TILE_KINDS } from "../core/tiles.js";
import { shanten, isComplete } from "../core/shanten.js";
import { evaluateWin, handValue, payments } from "../core/scoring.js";
import { buildWall } from "../core/wall.js";
import { chooseClaim, chooseDiscard } from "./bot.js";
import { PLAYER_NAMES, HUMAN, SEATS, HAND_SIZE, START_POINTS, TIMING, Phase } from "./config.js";

/**
 * @typedef {import("../core/scoring.js").Meld & { from?: number, claimed?: number }} Meld
 * @typedef {{ name: string, bot: boolean, hand: number[], melds: Meld[], discards: number[], score: number }} Seat
 * @typedef {{ ron: boolean, kong: boolean, pung: boolean, chows: [number, number][] }} ClaimOptions
 * @typedef {{ type: "ron" | "kong" | "pung" } | { type: "chow", tiles: [number, number] }} ClaimChoice
 * @typedef {{ kind: "concealed" | "added", t: number }} KongOption
 * @typedef {{ seat: number, tile: number }} SeatTile
 * @typedef {{ type: "draw", deltas: number[] }
 *   | { type: "win", winner: number, from: number | null, tile: number,
 *       ev: import("../core/scoring.js").Evaluation, V: number, deltas: number[] }} HandResult
 */

const CALLOUT_TEXT = { pung: "Pung!", kong: "Kong!", chow: "Chow!" };

export const hasOptions = (o) => Boolean(o && (o.ron || o.pung || o.kong || o.chows.length));

export class Game {
  /**
   * @param {object} [deps]
   * @param {(fn: () => void, ms: number) => void} [deps.schedule] timer, injectable for tests
   * @param {() => number} [deps.random]
   */
  constructor({ schedule = (fn, ms) => setTimeout(fn, ms), random = Math.random } = {}) {
    this.schedule = schedule;
    this.random = random;
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();

    /** Bumped every hand so stale timers from a previous hand do nothing. */
    this.gen = 0;
    /** @type {Seat[]} */ this.seats = [];
    /** @type {number[]} */ this.wall = [];
    this.dealer = 0;
    /** Dealer rotation within the round, 0–3 (shown as "East 1".."East 4"). */
    this.dealerIdx = 0;
    /** Round (prevailing) wind 0–3. */
    this.prevailing = 0;
    this.turn = 0;
    this.phase = Phase.IDLE;
    /** @type {SeatTile | null} the tile just drawn by `turn` */ this.drawn = null;
    /** @type {SeatTile | null} the latest discard, claimable */ this.last = null;
    /** Index into handView().list of the human's lifted tile, or -1. */
    this.sel = -1;
    /** @type {(ClaimOptions | null)[] | null} */ this.pending = null;
    this.afterKong = false;
    /** Show every hand face up (hand over). */
    this.reveal = false;
    /** @type {HandResult | null} */ this.result = null;
    /** @type {{ seat: number, text: string, at: number } | null} */ this.callout = null;
  }

  /* ---------- events ---------- */

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }
  emit(event, ...args) {
    for (const fn of this.listeners.get(event) ?? []) fn(...args);
  }
  changed() {
    this.emit("change");
  }

  /** Run `fn` after `ms`, unless a new hand has started since. */
  later(fn, ms) {
    const g = this.gen;
    this.schedule(() => {
      if (g === this.gen) fn();
    }, ms);
  }

  /* ---------- queries ---------- */

  /** Seat wind 0–3 (East..North) of seat `i`. */
  seatWind(i) {
    return (i - this.dealer + SEATS) % SEATS;
  }

  isHumanTurn() {
    return this.phase === Phase.DISCARD && this.turn === HUMAN;
  }

  /** The human's hand as displayed: sorted, with the just-drawn tile kept at the end. */
  handView() {
    const h = this.seats[HUMAN].hand.slice();
    let drawn = null;
    if (this.drawn && this.drawn.seat === HUMAN) {
      removeTile(h, this.drawn.tile);
      drawn = this.drawn.tile;
    }
    h.sort(byTile);
    if (drawn != null) h.push(drawn);
    return { list: h, drawnIdx: drawn != null ? h.length - 1 : -1 };
  }

  canSelfDraw(p) {
    if (!this.drawn || this.drawn.seat !== p) return false;
    const s = this.seats[p];
    return isComplete(counts(s.hand), s.melds.length);
  }

  /** Shanten of a seat's current hand (0 = one tile from winning). */
  shantenOf(p) {
    const s = this.seats[p];
    return shanten(counts(s.hand), s.melds.length);
  }

  /** @returns {KongOption[]} */
  kongOptions(p) {
    if (!this.wall.length) return [];
    const s = this.seats[p];
    const c = counts(s.hand);
    const out = [];
    for (let t = 0; t < TILE_KINDS; t++) if (c[t] === 4) out.push({ kind: "concealed", t });
    for (const m of s.melds) if (m.type === "pung" && c[m.tiles[0]]) out.push({ kind: "added", t: m.tiles[0] });
    return out;
  }

  /** What seat `q` may do with tile `t` discarded by `from`. @returns {ClaimOptions} */
  claimOptions(q, t, from) {
    const s = this.seats[q];
    const c = counts(s.hand);
    const o = { ron: false, kong: false, pung: false, chows: [] };
    c[t]++;
    o.ron = isComplete(c, s.melds.length);
    c[t]--;
    if (this.wall.length) {
      o.pung = c[t] >= 2;
      o.kong = c[t] >= 3;
      const isNextSeat = q === (from + 1) % SEATS;
      if (isNextSeat && t < FIRST_HONOR) {
        const n = rankOf(t);
        if (n >= 2 && c[t - 2] && c[t - 1]) o.chows.push([t - 2, t - 1]);
        if (n >= 1 && n <= 7 && c[t - 1] && c[t + 1]) o.chows.push([t - 1, t + 1]);
        if (n <= 6 && c[t + 1] && c[t + 2]) o.chows.push([t + 1, t + 2]);
      }
    }
    return o;
  }

  /* ---------- hand lifecycle ---------- */

  newGame() {
    this.seats = PLAYER_NAMES.map((name, i) => ({
      name,
      bot: i !== HUMAN,
      hand: [],
      melds: [],
      discards: [],
      score: START_POINTS,
    }));
    this.dealerIdx = 0;
    this.dealer = 0;
    this.prevailing = 0;
    this.startHand();
  }

  startHand() {
    this.gen++;
    this.wall = buildWall(this.random);
    for (const s of this.seats) {
      s.hand = [];
      s.melds = [];
      s.discards = [];
    }
    for (let r = 0; r < HAND_SIZE; r++) {
      for (let k = 0; k < SEATS; k++) this.seats[(this.dealer + k) % SEATS].hand.push(this.wall.shift());
    }
    this.last = null;
    this.result = null;
    this.reveal = false;
    this.sel = -1;
    this.callout = null;
    this.pending = null;
    this.emit("handstart");
    this.drawTile(this.dealer, false);
  }

  /** Deal the next hand; the deal passes on unless the dealer won or the hand was a draw. */
  nextHand() {
    const r = this.result;
    const dealerKeeps = r && (r.type === "draw" || r.winner === this.dealer);
    if (!dealerKeeps) {
      this.dealerIdx++;
      if (this.dealerIdx === SEATS) {
        this.dealerIdx = 0;
        this.prevailing = (this.prevailing + 1) % SEATS;
      }
      this.dealer = this.dealerIdx;
    }
    this.startHand();
  }

  /* ---------- turn flow ---------- */

  drawTile(p, fromBack) {
    if (!this.wall.length) return this.exhaustiveDraw();
    const t = fromBack ? this.wall.pop() : this.wall.shift();
    this.seats[p].hand.push(t);
    this.drawn = { seat: p, tile: t };
    this.turn = p;
    this.phase = Phase.DISCARD;
    this.afterKong = Boolean(fromBack);
    this.sel = -1;
    this.changed();
    if (this.seats[p].bot) this.later(() => this.botTurn(p), TIMING.botThink);
  }

  /** @param {KongOption} k */
  doKong(p, k) {
    const s = this.seats[p];
    if (k.kind === "concealed") {
      for (let i = 0; i < 4; i++) removeTile(s.hand, k.t);
      s.melds.push({ type: "kong", tiles: [k.t, k.t, k.t, k.t], concealed: true });
    } else {
      removeTile(s.hand, k.t);
      const m = s.melds.find((m) => m.type === "pung" && m.tiles[0] === k.t);
      m.type = "kong";
      m.tiles.push(k.t);
    }
    this.shout(p, "Kong!");
    this.drawTile(p, true);
  }

  discard(p, t) {
    const s = this.seats[p];
    removeTile(s.hand, t);
    s.discards.push(t);
    this.last = { seat: p, tile: t };
    this.drawn = null;
    this.sel = -1;
    this.afterKong = false;

    const opts = [null, null, null, null];
    for (let k = 1; k < SEATS; k++) {
      const q = (p + k) % SEATS;
      opts[q] = this.claimOptions(q, t, p);
    }
    this.pending = opts;

    if (p !== HUMAN && hasOptions(opts[HUMAN])) {
      this.phase = Phase.CLAIM;
      this.changed();
      return;
    }
    this.phase = Phase.WAIT;
    this.changed();
    this.later(() => this.resolveClaims(null), p === HUMAN ? TIMING.claimWindowAfterHuman : TIMING.claimWindowAfterBot);
  }

  /**
   * Settle who (if anyone) takes the last discard. Win beats pung/kong, which beat chow;
   * ties go to the first seat in turn order.
   * @param {ClaimChoice | null} humanChoice
   */
  resolveClaims(humanChoice) {
    if (!this.last) return;
    const { seat: p, tile: t } = this.last;
    const order = [1, 2, 3].map((k) => (p + k) % SEATS);
    const choice = {};
    for (const q of order) {
      if (q === HUMAN) choice[q] = humanChoice;
      else choice[q] = hasOptions(this.pending[q]) ? chooseClaim(this, q, this.pending[q], t) : null;
    }

    const ron = order.find((q) => choice[q]?.type === "ron");
    if (ron !== undefined) {
      this.seats[p].discards.pop();
      this.seats[ron].hand.push(t);
      return this.win(ron, p, t);
    }
    const pungOrKong = order.find((q) => choice[q]?.type === "pung" || choice[q]?.type === "kong");
    if (pungOrKong !== undefined) return this.applyClaim(pungOrKong, choice[pungOrKong], p, t);

    const next = order[0];
    if (choice[next]?.type === "chow") return this.applyClaim(next, choice[next], p, t);

    this.pending = null;
    this.drawTile(next, false);
  }

  /** @param {ClaimChoice} ch */
  applyClaim(q, ch, from, t) {
    const s = this.seats[q];
    this.seats[from].discards.pop();
    const need = ch.type === "kong" ? [t, t, t] : ch.type === "pung" ? [t, t] : ch.tiles;
    for (const x of need) removeTile(s.hand, x);
    s.melds.push({ type: ch.type, tiles: [...need, t].sort(byTile), concealed: false, from, claimed: t });
    this.shout(q, CALLOUT_TEXT[ch.type]);
    this.last = null;
    this.pending = null;
    if (ch.type === "kong") return this.drawTile(q, true);

    this.turn = q;
    this.phase = Phase.DISCARD;
    this.drawn = null;
    this.sel = -1;
    this.changed();
    if (s.bot) this.later(() => this.botTurn(q), TIMING.botThink);
  }

  /** Show a speech bubble ("Pung!") over a seat for a moment. */
  shout(seat, text) {
    const at = Date.now();
    this.callout = { seat, text, at };
    this.later(() => {
      if (this.callout && this.callout.at === at) {
        this.callout = null;
        this.changed();
      }
    }, TIMING.calloutVisible);
  }

  botTurn(p) {
    if (this.phase !== Phase.DISCARD || this.turn !== p) return;
    if (this.canSelfDraw(p)) return this.win(p, null, this.drawn.tile);
    const kongs = this.kongOptions(p);
    if (kongs.length) return this.doKong(p, kongs[0]);
    this.discard(p, chooseDiscard(this, p));
  }

  /* ---------- end of hand ---------- */

  /** @param {number | null} from discarder, or null when self-drawn */
  win(q, from, tile) {
    const selfDrawn = from == null;
    const s = this.seats[q];
    const ev = evaluateWin({
      hand: s.hand,
      melds: s.melds,
      selfDrawn,
      seatWind: this.seatWind(q),
      roundWind: this.prevailing,
      afterKong: this.afterKong,
      lastTile: !this.wall.length,
    });
    const V = handValue(ev.total);
    const deltas = payments(q, from, V, SEATS);
    this.seats.forEach((seat, i) => {
      seat.score += deltas[i];
    });

    this.phase = Phase.OVER;
    this.reveal = true;
    this.pending = null;
    this.last = null;
    this.turn = q;
    this.result = { type: "win", winner: q, from, tile, ev, V, deltas };
    this.shout(q, selfDrawn ? "Self-drawn!" : "Win!");
    this.changed();
    this.later(() => this.emit("result"), TIMING.resultAfterWin);
  }

  exhaustiveDraw() {
    this.phase = Phase.OVER;
    this.reveal = true;
    this.pending = null;
    this.drawn = null;
    this.result = { type: "draw", deltas: [0, 0, 0, 0] };
    this.changed();
    this.later(() => this.emit("result"), TIMING.resultAfterDraw);
  }

  /* ---------- human actions (no-ops when not allowed) ---------- */

  /** Tap a tile in the human's hand: first tap lifts it, second tap discards it. */
  tapTile(i) {
    if (!this.isHumanTurn()) return;
    if (this.sel === i) return this.discard(HUMAN, this.handView().list[i]);
    this.sel = i;
    this.changed();
  }

  discardSelected() {
    if (!this.isHumanTurn() || this.sel < 0) return;
    this.discard(HUMAN, this.handView().list[this.sel]);
  }

  declareSelfDraw() {
    if (!this.isHumanTurn()) return;
    this.win(HUMAN, null, this.drawn.tile);
  }

  declareKong(index) {
    if (!this.isHumanTurn()) return;
    this.doKong(HUMAN, this.kongOptions(HUMAN)[index]);
  }

  /**
   * Answer the claim prompt for the last discard.
   * @param {"ron" | "kong" | "pung" | "chow" | "pass"} type
   * @param {number} [chowIndex] which of pending chows
   */
  answerClaim(type, chowIndex = 0) {
    if (this.phase !== Phase.CLAIM) return;
    const o = this.pending[HUMAN];
    this.phase = Phase.WAIT;
    if (type === "pass") return this.resolveClaims(null);
    if (type === "chow") return this.resolveClaims({ type: "chow", tiles: o.chows[chowIndex] });
    return this.resolveClaims({ type });
  }
}
