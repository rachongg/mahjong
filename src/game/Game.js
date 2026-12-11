/**
 * The game engine: state and rules for one table of four. It knows nothing about the DOM or the
 * network; the UI (or the multiplayer server) subscribes to events and calls the public actions.
 *
 * Any seat can be a person or a bot. Player actions take the seat they're made from and are
 * no-ops when that seat isn't allowed to make them, so untrusted input can be passed straight in.
 *
 * Events:
 *   "change"    state changed, re-render
 *   "handstart" a new hand was dealt
 *   "result"    a hand ended and the result should be shown
 */
import { counts, removeTile, byTile, FIRST_HONOR, rankOf, suitOf, TILE_KINDS, FACE_DOWN } from "../core/tiles.js";
import { winShanten, isWinningHand, fitsSuit } from "../core/rules.js";
import { buildWall } from "../core/wall.js";
import { chooseClaim, chooseDiscard } from "./bot.js";
import { PLAYER_NAMES, HUMAN, SEATS, HAND_SIZE, TIMING, Phase } from "./config.js";

/**
 * @typedef {{ type: "pung" | "kong" | "chow", tiles: number[], concealed: boolean, from?: number, claimed?: number }} Meld
 * @typedef {{ name: string, bot: boolean, hand: number[], melds: Meld[], sel: number, order: number[] | null }} Seat
 *   `sel` is the index into handView().list of the lifted tile, or -1. `order` is the player's own
 *   arrangement of their hand, or null to keep it sorted.
 * @typedef {{ name: string, bot: boolean }} PlayerSpec
 * @typedef {{ ron: boolean, kong: boolean, pung: boolean, chows: [number, number][] }} ClaimOptions
 * @typedef {{ type: "ron" | "kong" | "pung" } | { type: "chow", tiles: [number, number] }} ClaimChoice
 * @typedef {{ kind: "concealed" | "added", t: number }} KongOption
 * @typedef {{ seat: number, tile: number }} SeatTile
 * @typedef {{ type: "draw" } | { type: "win", winner: number, from: number | null, tile: number }} HandResult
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
    /** Every discarded tile not claimed, oldest first: the shared pile in the middle of the table. */
    /** @type {number[]} */ this.discards = [];
    /** Who deals (and so plays first) this hand. */
    this.dealer = 0;
    this.turn = 0;
    this.phase = Phase.IDLE;
    /**
     * The tile just drawn by `turn`. It stands beside the rack until played, unless the player
     * drags it into the rack themselves (`placed`).
     * @type {(SeatTile & { placed?: boolean }) | null}
     */
    this.drawn = null;
    /** @type {SeatTile | null} the latest discard, claimable */ this.last = null;
    /** @type {(ClaimOptions | null)[] | null} what each seat may do with the last discard */
    this.pending = null;
    /** @type {(ClaimChoice | null | undefined)[]} people's answers to `pending`; undefined = not yet */
    this.answers = [];
    /** Seats that pressed "Next hand" (people only; bots are always ready). */
    this.ready = new Set();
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

  /** Stop for good: pending timers do nothing. */
  stop() {
    this.gen++;
  }

  /* ---------- queries ---------- */

  /** Is it person `p`'s turn to discard? */
  isTurnOf(p) {
    return this.phase === Phase.DISCARD && this.turn === p && !this.seats[p].bot;
  }

  /** Is person `p` being asked whether to claim the last discard (and hasn't answered)? */
  awaitingClaim(p) {
    return (
      this.phase === Phase.CLAIM && !this.seats[p].bot && hasOptions(this.pending?.[p]) && this.answers[p] === undefined
    );
  }

  /**
   * Seat `p`'s hand as displayed. Sorted by default, or in the order the player arranged it.
   * The just-drawn tile stays apart, last, reported as `drawnIdx`, until it's played or the
   * player drags it into the rack; rearranging the other tiles never pulls it in.
   */
  handView(p) {
    const seat = this.seats[p];
    const h = seat.hand.slice();
    let drawn = null;
    if (this.drawn && this.drawn.seat === p && !this.drawn.placed) {
      removeTile(h, this.drawn.tile);
      drawn = this.drawn.tile;
    }

    let list;
    if (seat.order) {
      // Keep the arranged tiles that are still in the rack, in the player's order; new ones after.
      const remaining = counts(h);
      list = [];
      for (const t of seat.order) {
        if (remaining[t] > 0) {
          list.push(t);
          remaining[t]--;
        }
      }
      remaining.forEach((n, t) => {
        for (let k = 0; k < n; k++) list.push(t);
      });
    } else {
      list = h.sort(byTile);
    }
    if (drawn != null) list.push(drawn);
    return { list, drawnIdx: drawn != null ? list.length - 1 : -1 };
  }

  canSelfDraw(p) {
    if (!this.drawn || this.drawn.seat !== p) return false;
    const s = this.seats[p];
    return isWinningHand(counts(s.hand), s.melds);
  }

  /** Shanten of a seat's current hand (0 = one tile from winning). */
  shantenOf(p) {
    const s = this.seats[p];
    return winShanten(counts(s.hand), s.melds);
  }

  /**
   * While person `p` is being offered a claim, the discarded tile if they can pung (or kong) it,
   * otherwise null. The UI makes the matching tiles in hand glow.
   */
  pungableTile(p) {
    if (!this.awaitingClaim(p)) return null;
    const o = this.pending[p];
    return o.pung || o.kong ? this.last.tile : null;
  }

  /**
   * Everything seat `p` may see, as plain data: their own hand, everyone's tile counts, melds and
   * the discards, but not the other hands (until the hand is over) or the wall.
   */
  view(p) {
    const me = this.seats[p];
    const over = this.phase === Phase.OVER;
    const live = this.isTurnOf(p);
    const claim = this.awaitingClaim(p) ? this.pending[p] : null;
    return {
      me: p,
      phase: this.phase,
      turn: this.turn,
      dealer: this.dealer,
      reveal: this.reveal,
      wall: this.wall.length,
      seats: this.seats.map((s, q) => ({
        name: s.name,
        bot: s.bot,
        tiles: q === p || this.reveal ? s.hand.slice() : s.hand.map(() => FACE_DOWN),
        melds: s.melds.map((m) => ({ ...m, tiles: m.tiles.slice() })),
      })),
      discards: this.discards.slice(),
      last: this.last && { ...this.last },
      result: this.result && { ...this.result },
      callout: this.callout && { seat: this.callout.seat, text: this.callout.text, age: Date.now() - this.callout.at },
      hand: { ...this.handView(p), sel: me.sel, arranged: me.order != null },
      live,
      claim,
      /** Someone else is still deciding whether to claim. */
      othersDeciding: this.phase === Phase.CLAIM && !claim,
      pungable: this.pungableTile(p),
      canWin: live && this.canSelfDraw(p),
      kongs: live ? this.kongOptions(p) : [],
      oneAway: !over && this.seats.length > 0 && this.shantenOf(p) === 0,
      readyNext: this.ready.has(p),
      /** People the next hand is waiting for. */
      waitingFor: over ? this.seats.filter((s, q) => !s.bot && !this.ready.has(q)).map((s) => s.name) : [],
    };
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

  /**
   * What seat `q` may do with tile `t` discarded by `from`. Claims that could never be part of a
   * winning hand aren't offered: once a Chow is down, the whole hand has to be that suit or honors
   * (see core/rules.js), so only sets in that suit or of honors; and a Chow only if every set
   * already down is in its suit or of honors.
   * @returns {ClaimOptions}
   */
  claimOptions(q, t, from) {
    const s = this.seats[q];
    const c = counts(s.hand);
    const o = { ron: false, kong: false, pung: false, chows: [] };
    c[t]++;
    o.ron = isWinningHand(c, s.melds);
    c[t]--;
    // Honors go with any suit, so they never rule a claim out.
    const chowDown = s.melds.find((m) => m.type === "chow");
    const inChowSuit = !chowDown || fitsSuit(t, suitOf(chowDown.tiles[0]));
    const meldsInSuit = s.melds.every((m) => fitsSuit(m.tiles[0], suitOf(t)));
    if (this.wall.length && inChowSuit) {
      o.pung = c[t] >= 2;
      o.kong = c[t] >= 3;
      const isNextSeat = q === (from + 1) % SEATS;
      if (isNextSeat && t < FIRST_HONOR && meldsInSuit) {
        const n = rankOf(t);
        if (n >= 2 && c[t - 2] && c[t - 1]) o.chows.push([t - 2, t - 1]);
        if (n >= 1 && n <= 7 && c[t - 1] && c[t + 1]) o.chows.push([t - 1, t + 1]);
        if (n <= 6 && c[t + 1] && c[t + 2]) o.chows.push([t + 1, t + 2]);
      }
    }
    return o;
  }

  /* ---------- hand lifecycle ---------- */

  /** @param {PlayerSpec[]} [players] who sits where; by default you against three cats */
  newGame(players = PLAYER_NAMES.map((name, i) => ({ name, bot: i !== HUMAN }))) {
    this.seats = players.map(({ name, bot }) => ({ name, bot, hand: [], melds: [], sel: -1, order: null }));
    this.dealer = 0;
    this.startHand();
  }

  startHand() {
    this.gen++;
    this.wall = buildWall(this.random);
    for (const s of this.seats) {
      s.hand = [];
      s.melds = [];
      s.sel = -1;
      s.order = null;
    }
    this.discards = [];
    for (let r = 0; r < HAND_SIZE; r++) {
      for (let k = 0; k < SEATS; k++) this.seats[(this.dealer + k) % SEATS].hand.push(this.wall.shift());
    }
    this.last = null;
    this.result = null;
    this.reveal = false;
    this.callout = null;
    this.pending = null;
    this.answers = [];
    this.ready = new Set();
    this.emit("handstart");
    this.drawTile(this.dealer, false);
  }

  /** Deal the next hand; the deal passes on unless the dealer won or the hand was a draw. */
  nextHand() {
    const r = this.result;
    const dealerKeeps = r && (r.type === "draw" || r.winner === this.dealer);
    if (!dealerKeeps) this.dealer = (this.dealer + 1) % SEATS;
    this.startHand();
  }

  /* ---------- turn flow ---------- */

  drawTile(p, fromBack) {
    if (!this.wall.length) return this.exhaustiveDraw();
    const t = fromBack ? this.wall.pop() : this.wall.shift();
    this.seats[p].hand.push(t);
    this.drawn = { seat: p, tile: t, placed: false };
    this.turn = p;
    this.phase = Phase.DISCARD;
    this.seats[p].sel = -1;
    // Four of a kind must be shown as a kong straight away (then draw again), unless the
    // tile just drawn wins: then the player can take the win instead.
    const kong = !this.canSelfDraw(p) && this.kongOptions(p)[0];
    if (kong) return this.doKong(p, kong);
    // A person whose hand is now complete wins straight away instead of being asked to discard.
    if (!this.seats[p].bot && this.canSelfDraw(p)) return this.win(p, null, t);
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
    this.discards.push(t);
    this.last = { seat: p, tile: t };
    this.drawn = null;
    s.sel = -1;

    const opts = [null, null, null, null];
    for (let k = 1; k < SEATS; k++) {
      const q = (p + k) % SEATS;
      opts[q] = this.claimOptions(q, t, p);
    }
    this.pending = opts;
    this.answers = [];

    // A person who can win with this tile takes it without being asked (a win beats any other claim).
    const personWins = opts.some((o, q) => o?.ron && !this.seats[q].bot);
    for (const [q, o] of opts.entries()) if (o?.ron && !this.seats[q].bot) this.answers[q] = { type: "ron" };

    // If anyone (a person) could claim it, wait for their answers; otherwise pause briefly.
    if (!personWins && opts.some((o, q) => o && !this.seats[q].bot && hasOptions(o))) {
      this.phase = Phase.CLAIM;
      this.changed();
      return;
    }
    this.phase = Phase.WAIT;
    this.changed();
    this.later(() => this.resolveClaims(null), TIMING.claimWindow);
  }

  /**
   * Settle who (if anyone) takes the last discard, from people's answers and bots' choices.
   * Win beats pung/kong, which beat chow; ties go to the first seat in turn order.
   */
  resolveClaims() {
    if (!this.last || this.phase !== Phase.WAIT) return;
    const { seat: p, tile: t } = this.last;
    const order = [1, 2, 3].map((k) => (p + k) % SEATS);
    const choice = {};
    for (const q of order) {
      const o = this.pending[q];
      if (!hasOptions(o)) choice[q] = null;
      else if (this.seats[q].bot) choice[q] = chooseClaim(this, q, o, t);
      else choice[q] = this.answers[q] ?? null;
    }

    const ron = order.find((q) => choice[q]?.type === "ron");
    if (ron !== undefined) {
      this.discards.pop();
      this.seats[ron].hand.push(t);
      return this.win(ron, p, t);
    }
    const pungOrKong = order.find((q) => choice[q]?.type === "pung" || choice[q]?.type === "kong");
    if (pungOrKong !== undefined) return this.applyClaim(pungOrKong, choice[pungOrKong], p, t);

    const next = order[0];
    if (choice[next]?.type === "chow") return this.applyClaim(next, choice[next], p, t);

    this.pending = null;
    this.answers = [];
    this.drawTile(next, false);
  }

  /** @param {ClaimChoice} ch */
  applyClaim(q, ch, from, t) {
    const s = this.seats[q];
    this.discards.pop();
    const need = ch.type === "kong" ? [t, t, t] : ch.type === "pung" ? [t, t] : ch.tiles;
    for (const x of need) removeTile(s.hand, x);
    s.melds.push({ type: ch.type, tiles: [...need, t].sort(byTile), concealed: false, from, claimed: t });
    this.shout(q, CALLOUT_TEXT[ch.type]);
    this.last = null;
    this.pending = null;
    this.answers = [];
    if (ch.type === "kong") return this.drawTile(q, true);

    this.turn = q;
    this.phase = Phase.DISCARD;
    this.drawn = null;
    s.sel = -1;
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
    // The seat may have been taken over by a person since this was scheduled.
    if (this.phase !== Phase.DISCARD || this.turn !== p || !this.seats[p].bot) return;
    if (this.canSelfDraw(p)) return this.win(p, null, this.drawn.tile);
    const kongs = this.kongOptions(p);
    if (kongs.length) return this.doKong(p, kongs[0]);
    this.discard(p, chooseDiscard(this, p));
  }

  /* ---------- end of hand ---------- */

  /** @param {number | null} from discarder, or null when self-drawn */
  win(q, from, tile) {
    const selfDrawn = from == null;

    this.phase = Phase.OVER;
    this.reveal = true;
    this.pending = null;
    this.last = null;
    this.turn = q;
    this.result = { type: "win", winner: q, from, tile };
    this.shout(q, selfDrawn ? "Self-drawn!" : "Win!");
    this.changed();
    this.later(() => this.emit("result"), TIMING.resultAfterWin);
  }

  exhaustiveDraw() {
    this.phase = Phase.OVER;
    this.reveal = true;
    this.pending = null;
    this.drawn = null;
    this.result = { type: "draw" };
    this.changed();
    this.later(() => this.emit("result"), TIMING.resultAfterDraw);
  }

  /* ---------- seats changing hands ---------- */

  /**
   * Hand a seat to a bot (a person left or lost their connection) or back to a person. A bot
   * picks up wherever the seat was: its turn, a claim it was being asked about, the next hand.
   */
  setBot(p, bot) {
    const s = this.seats[p];
    if (!s || s.bot === bot) return;
    s.bot = bot;
    if (bot) {
      s.sel = -1;
      if (this.phase === Phase.CLAIM) return this.claimAnswered();
      if (this.phase === Phase.DISCARD && this.turn === p) this.later(() => this.botTurn(p), TIMING.botThink);
      if (this.phase === Phase.OVER) return this.checkReady();
    }
    this.changed();
  }

  /* ---------- player actions (no-ops when not allowed) ---------- */

  /**
   * Tap a tile in seat `p`'s hand: first tap lifts it, second tap discards it.
   * While a pung is on offer, tapping a matching tile claims it.
   */
  tapTile(p, i) {
    const { list } = this.handView(p);
    if (!(i >= 0 && i < list.length)) return;
    // During a claim, tapping one of the glowing matching tiles takes the pung.
    const pungable = this.pungableTile(p);
    if (pungable != null) {
      if (list[i] === pungable) this.answerClaim(p, "pung");
      return;
    }
    if (!this.isTurnOf(p)) return;
    if (this.seats[p].sel === i) return this.discard(p, list[i]);
    this.seats[p].sel = i;
    this.changed();
  }

  /**
   * Rearrange seat `p`'s hand: move the tile at display index `from` to index `to`.
   * Allowed at any time during a hand. `expected` guards against a stale index.
   */
  moveTile(p, from, to, expected) {
    const s = this.seats[p];
    const { list, drawnIdx } = this.handView(p);
    if (!(from >= 0 && from < list.length) || !(to >= 0 && to < list.length)) return;
    if (expected != null && list[from] !== expected) return;
    // Rack tiles move within the rack; the drawn tile stays beside it unless it's the one moved.
    if (drawnIdx >= 0 && from !== drawnIdx) to = Math.min(to, drawnIdx - 1);
    if (from === to) return;
    const lifted = s.sel >= 0 ? list[s.sel] : null;
    const [t] = list.splice(from, 1);
    list.splice(to, 0, t);
    if (drawnIdx >= 0 && from === drawnIdx)
      this.drawn.placed = true; // dragged into the rack
    else if (drawnIdx >= 0) list.pop(); // the order is the rack's; the drawn tile isn't in it
    s.order = list;
    // Keep the same tile lifted after the move.
    if (lifted != null) s.sel = s.sel === from ? to : this.handView(p).list.indexOf(lifted);
    this.changed();
  }

  /** Go back to the automatically sorted hand. */
  sortHand(p) {
    const s = this.seats[p];
    if (!s.order) return;
    s.order = null;
    s.sel = -1;
    this.changed();
  }

  discardSelected(p) {
    const { sel } = this.seats[p];
    if (!this.isTurnOf(p) || sel < 0) return;
    this.discard(p, this.handView(p).list[sel]);
  }

  declareSelfDraw(p) {
    if (!this.isTurnOf(p) || !this.canSelfDraw(p)) return;
    this.win(p, null, this.drawn.tile);
  }

  declareKong(p, index) {
    const k = this.isTurnOf(p) && this.kongOptions(p)[index];
    if (k) this.doKong(p, k);
  }

  /**
   * Answer the claim prompt for the last discard. Play moves on once everyone asked has answered.
   * @param {"ron" | "kong" | "pung" | "chow" | "pass"} type
   * @param {number} [chowIndex] which of pending chows
   */
  answerClaim(p, type, chowIndex = 0) {
    if (!this.awaitingClaim(p)) return;
    const o = this.pending[p];
    let choice;
    if (type === "pass") choice = null;
    else if (type === "chow" && o.chows[chowIndex]) choice = { type: "chow", tiles: o.chows[chowIndex] };
    else if ((type === "ron" || type === "kong" || type === "pung") && o[type]) choice = { type };
    else return; // not on offer
    this.answers[p] = choice;
    this.claimAnswered();
  }

  /** Resolve the claim once nobody is left to answer. */
  claimAnswered() {
    if (this.seats.some((_, q) => this.awaitingClaim(q))) return this.changed();
    this.phase = Phase.WAIT;
    this.resolveClaims();
  }

  /** Seat `p` is ready for the next hand; it's dealt once every person is. */
  readyNext(p) {
    if (this.phase !== Phase.OVER || this.seats[p].bot) return;
    this.ready.add(p);
    this.checkReady();
  }

  checkReady() {
    const people = this.seats.map((s, q) => (s.bot ? -1 : q)).filter((q) => q >= 0);
    // A table of only bots waits for a person to come back rather than playing on by itself.
    if (people.length && people.every((q) => this.ready.has(q))) return this.nextHand();
    this.changed();
  }
}
