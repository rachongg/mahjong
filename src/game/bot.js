/**
 * Bot decision making. Bots play for speed: lowest shanten (towards a hand that wins under
 * core/rules.js), most useful tiles. Now and then
 * they make a mistake (see BOT_MISTAKES) so the game is easier to win.
 * These functions only read game state (and the game's RNG); the Game applies the decisions.
 */
import { counts, isHonor, isTermOrHonor, TILE_KINDS, COPIES_PER_TILE } from "../core/tiles.js";
import { winShanten as shanten } from "../core/rules.js";
import { BOT_MISTAKES } from "./config.js";

/** How many copies of each tile seat `p` has not seen (not in own hand, any discard or meld). */
export function unseenFor(game, p) {
  const u = new Array(TILE_KINDS).fill(COPIES_PER_TILE);
  for (const t of game.seats[p].hand) u[t]--;
  for (const t of game.discards) u[t]--;
  for (const s of game.seats) for (const m of s.melds) for (const t of m.tiles) u[t]--;
  return u.map((x) => Math.max(0, x));
}

/**
 * Pick a discard. Usually the best one; occasionally (BOT_MISTAKES.discard) a different tile that
 * sets the hand back at most one step, like a careless human would.
 */
export function chooseDiscard(game, p) {
  const best = bestDiscard(game, p);
  if (game.random() >= BOT_MISTAKES.discard) return best.t;

  const s = game.seats[p];
  const c = counts(s.hand);
  const m = s.melds;
  const mistakes = [];
  for (let t = 0; t < TILE_KINDS; t++) {
    if (!c[t] || t === best.t) continue;
    c[t]--;
    if (shanten(c, m) <= best.sh + 1) mistakes.push(t);
    c[t]++;
  }
  if (!mistakes.length) return best.t;
  return mistakes[Math.floor(game.random() * mistakes.length)];
}

/** The tile that leaves the lowest shanten with the most accepting tiles. */
export function bestDiscard(game, p) {
  const s = game.seats[p];
  const c = counts(s.hand);
  const m = s.melds;
  const unseen = unseenFor(game, p);
  let best = null;

  for (let t = 0; t < TILE_KINDS; t++) {
    if (!c[t]) continue;
    c[t]--;
    const sh = shanten(c, m);
    if (best && sh > best.sh) {
      c[t]++;
      continue;
    }

    // Ukeire: how many unseen tiles would improve the hand.
    let uke = 0;
    for (let u = 0; u < TILE_KINDS; u++) {
      if (!unseen[u]) continue;
      c[u]++;
      if (shanten(c, m) < sh) uke += unseen[u];
      c[u]--;
    }
    c[t]++;

    // Tie-breaks: throw lonely honors and terminals first, prefer tiles already out.
    let pref = 0;
    if (isHonor(t) && c[t] === 1) pref += 4;
    else if (isTermOrHonor(t)) pref += 2;
    pref += Math.min(3, COPIES_PER_TILE - unseen[t] - c[t]) * 0.5;

    const key = sh * 10000 - uke * 10 - pref;
    if (!best || key < best.key) best = { t, sh, key };
  }
  return best;
}

/** Lowest shanten reachable by discarding one tile from `c`, given melds `m`. */
function bestAfterDiscard(c, m) {
  let best = 9;
  for (let t = 0; t < TILE_KINDS; t++) {
    if (!c[t]) continue;
    c[t]--;
    best = Math.min(best, shanten(c, m));
    c[t]++;
  }
  return best;
}

/**
 * Decide whether to claim discard `t`.
 * @param {import("./Game.js").ClaimOptions} o what the seat is allowed to do
 * @returns {import("./Game.js").ClaimChoice | null}
 */
export function chooseClaim(game, q, o, t) {
  if (o.ron) return { type: "ron" };
  const choice = bestClaim(game, q, o, t);
  // Sometimes a bot doesn't notice it could have used the tile.
  if (choice && game.random() < BOT_MISTAKES.missClaim) return null;
  return choice;
}

/** The claim a bot playing its best would make (never a win; chooseClaim handles that). */
function bestClaim(game, q, o, t) {
  const s = game.seats[q];
  const c = counts(s.hand);
  const m = s.melds;
  const cur = shanten(c, m);

  if (o.pung) {
    c[t] -= 2;
    const after = bestAfterDiscard(c, [...m, { type: "pung", tiles: [t, t, t] }]);
    c[t] += 2;
    if (after < cur) return { type: "pung" };
  }
  if (cur <= 3) {
    for (const pair of o.chows) {
      c[pair[0]]--;
      c[pair[1]]--;
      const after = bestAfterDiscard(c, [...m, { type: "chow", tiles: [...pair, t] }]);
      c[pair[0]]++;
      c[pair[1]]++;
      if (after < cur) return { type: "chow", tiles: pair };
    }
  }
  return null;
}
