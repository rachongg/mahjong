/** The result card and the help card. */
import { tileName, sortedTiles } from "../core/tiles.js";
import { PLAYER_NAMES, HUMAN } from "../game/config.js";
import { tileEl, tileSVG } from "./tileArt.js";
import { meldHTML } from "./render.js";
import { $, fmt } from "./dom.js";

export const openOverlay = (id, focusId) => {
  $(id).hidden = false;
  if (focusId) $(focusId).focus();
};
export const closeOverlay = (id) => {
  $(id).hidden = true;
};

/** @param {import("../game/Game.js").Game} game */
export function showResult(game) {
  const r = game.result;
  if (!r) return;

  if (r.type === "draw") {
    $("resTitle").textContent = "Draw";
    $("resSub").textContent = "The wall ran out before anyone finished a hand. The dealer stays.";
    $("resHand").innerHTML = "";
    $("resFans").innerHTML = "";
  } else {
    const w = game.seats[r.winner];
    $("resTitle").textContent = r.winner === HUMAN ? "You win!" : `${w.name} wins`;
    $("resSub").textContent =
      r.from == null
        ? `Self-drawn ${tileName(r.tile)}`
        : `On ${r.from === HUMAN ? "your" : PLAYER_NAMES[r.from] + "'s"} discard: ${tileName(r.tile)}`;

    let marked = false;
    const hand = sortedTiles(w.hand)
      .map((t) => {
        const isWinTile = !marked && t === r.tile;
        if (isWinTile) marked = true;
        return tileEl(t, 0, isWinTile ? "win" : "");
      })
      .join("");
    $("resHand").innerHTML =
      `<span class="meld" style="display:flex;gap:1px">${hand}</span>` + w.melds.map((m) => meldHTML(m, 0)).join("");

    const payer = r.from == null ? "everyone pays" : "discarder pays ×2";
    $("resFans").innerHTML =
      r.ev.fans.map(([name, fan]) => `<li><span>${name}</span><b>${fan}</b></li>`).join("") +
      `<li class="total"><span>${r.ev.total} fan · worth ${fmt(r.V)}</span><b>${payer}</b></li>`;
  }

  $("resPay").innerHTML = game.seats
    .map((s, i) => {
      const d = r.deltas[i];
      const cls = d > 0 ? "up" : d < 0 ? "down" : "";
      return `<div><span>${s.name}</span><span class="${cls}">${d > 0 ? "+" : ""}${fmt(d)}</span><span class="score">${fmt(s.score)}</span></div>`;
    })
    .join("");

  openOverlay("result", "nextBtn");
}

/** Fill the static tile art: header logo and the help card's suit rows. */
export function renderStaticArt() {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  $("logoTile").innerHTML = tileSVG(31);
  $("helpChars").innerHTML = range(0, 8)
    .map((t) => tileEl(t))
    .join("");
  $("helpCoins").innerHTML = range(9, 17)
    .map((t) => tileEl(t))
    .join("");
  $("helpBamboo").innerHTML = range(18, 26)
    .map((t) => tileEl(t))
    .join("");
  $("helpHonors").innerHTML = range(27, 33)
    .map((t) => tileEl(t))
    .join("");
}
