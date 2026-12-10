/**
 * Bot decision making. Bots play for speed (lowest shanten, most useful tiles) and value honors.
 * These functions only read game state; the Game applies the decisions.
 */
import { counts, isHonor, isTermOrHonor, isDragon, windTile, TILE_KINDS, COPIES_PER_TILE } from "../core/tiles.js";
import { shanten } from "../core/shanten.js";

/** How many copies of each tile seat `p` has not seen (not in own hand, any discard or meld). */
export function unseenFor(game, p) {
  const u = new Array(TILE_KINDS).fill(COPIES_PER_TILE);
  for (const t of game.seats[p].hand) u[t]--;
  for (const s of game.seats) {
    for (const t of s.discards) u[t]--;
    for (const m of s.melds) for (const t of m.tiles) u[t]--;
  }
  return u.map((x) => Math.max(0, x));
}

function isValuableHonor(game, p, t) {
  return isDragon(t) || t === windTile(game.seatWind(p)) || t === windTile(game.prevailing);
}

/** Pick the tile that leaves the lowest shanten with the most accepting tiles. */
export function chooseDiscard(game, p) {
  const s = game.seats[p];
  const c = counts(s.hand);
  const m = s.melds.length;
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

    // Tie-breaks: throw lonely honors and terminals first, keep valuable honors, prefer tiles already out.
    let pref = 0;
    if (isHonor(t) && c[t] === 1) pref += isValuableHonor(game, p, t) ? 2 : 4;
    else if (isTermOrHonor(t)) pref += 2;
    pref += Math.min(3, COPIES_PER_TILE - unseen[t] - c[t]) * 0.5;

    const key = sh * 10000 - uke * 10 - pref;
    if (!best || key < best.key) best = { t, sh, key };
  }
  return best.t;
}

/** Lowest shanten reachable by discarding one tile from `c`. */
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
  const s = game.seats[q];
  const c = counts(s.hand);
  const m = s.melds.length;
  const cur = shanten(c, m);
  const valuable = isValuableHonor(game, q, t);

  if (o.kong && valuable) return { type: "kong" };
  if (o.pung) {
    c[t] -= 2;
    const after = bestAfterDiscard(c, m + 1);
    c[t] += 2;
    if (after < cur || (valuable && after <= cur)) return { type: "pung" };
  }
  if (cur <= 3) {
    for (const pair of o.chows) {
      c[pair[0]]--;
      c[pair[1]]--;
      const after = bestAfterDiscard(c, m + 1);
      c[pair[0]]++;
      c[pair[1]]++;
      if (after < cur) return { type: "chow", tiles: pair };
    }
  }
  return null;
}
