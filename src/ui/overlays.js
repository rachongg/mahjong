/** The result card and the help card. */
import { tileName, sortedTiles } from "../core/tiles.js";
import { tileEl, tileSVG } from "./tileArt.js";
import { meldHTML } from "./render.js";
import { groupHand } from "../core/rules.js";
import { $ } from "./dom.js";

export const openOverlay = (id, focusId) => {
  $(id).hidden = false;
  if (focusId) $(focusId).focus();
};
export const closeOverlay = (id) => {
  $(id).hidden = true;
};

/** @param {any} state the table as you see it (Game#view); every hand is face up by now */
export function showResult(state) {
  const r = state?.result;
  if (!r) return;

  if (r.type === "draw") {
    $("resTitle").textContent = "Draw";
    $("resSub").textContent = "The wall ran out before anyone finished a hand.";
    $("resHand").innerHTML = "";
  } else {
    const w = state.seats[r.winner];
    $("resTitle").textContent = r.winner === state.me ? "Your winning hand" : `${w.name}'s winning hand`;
    $("resSub").textContent =
      r.from == null
        ? `Self-drawn ${tileName(r.tile)}`
        : `On ${r.from === state.me ? "your" : state.seats[r.from].name + "'s"} discard: ${tileName(r.tile)}`;

    // How it won: the sets of 3 (the ones in hand, then the claimed ones), then the pair.
    const groups = groupHand(w.tiles);
    const pair = groups?.pop();
    const group = (g) => `<span class="meld">${g.map((t) => tileEl(t)).join("")}</span>`;
    $("resHand").innerHTML = groups
      ? groups.map(group).join("") + w.melds.map((m) => meldHTML(m, 0)).join("") + group(pair)
      : group(sortedTiles(w.tiles)); // tiles that don't split into sets: just the hand
  }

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

  // Example winning hands, one set at a time (tile numbers as in core/tiles.js).
  const hand = (sets) => sets.map((set) => `<span class="set">${set.map((t) => tileEl(t)).join("")}</span>`).join("");
  // Coins 2-3-4, 5-6-7, 7-8-9, three East winds, a pair of 5 Coins.
  $("helpWinChow").innerHTML = hand([
    [10, 11, 12],
    [13, 14, 15],
    [15, 16, 17],
    [27, 27, 27],
    [13, 13],
  ]);
  // Three 2 Characters, three 5 Coins, three 8 Bamboo, three red dragons, a pair of 7 Bamboo.
  $("helpWinTriples").innerHTML = hand([
    [1, 1, 1],
    [13, 13, 13],
    [25, 25, 25],
    [31, 31, 31],
    [24, 24],
  ]);
}

/** A short notice at the top of the screen that goes away by itself. */
let toastTimer = 0;
export function showToast(message, ms = 4000) {
  const el = $("toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}
