/**
 * Renders a Game into the table markup. Pure read of game state → innerHTML.
 */
import { tileName, sortedTiles, FACE_DOWN, WIND_EN, WINDS_CJK } from "../core/tiles.js";
import { PLAYER_NAMES, HUMAN, Phase } from "../game/config.js";
import { tileEl, tileSVG, miniTiles } from "./tileArt.js";
import { $, fmt } from "./dom.js";

const AVATAR_COLORS = ["var(--r7)", "var(--r6)", "var(--r2)", "var(--r1)"];
/** How each seat's tiles face: you, right, across, left. */
export const SEAT_ROTATION = [0, 270, 180, 90];
const AVATAR_SRC = "cat.png";

/** @param {import("../game/Game.js").Game} game */
function plate(game, i) {
  const s = game.seats[i];
  const active = game.phase !== Phase.OVER && game.turn === i;
  const wind = game.seatWind(i);
  const call = game.callout?.seat === i ? `<span class="callout">${game.callout.text}</span>` : "";
  return `<div class="plate${active ? " active" : ""}">${call}
    <span class="ava" style="background:${AVATAR_COLORS[i]}"><img src="${AVATAR_SRC}" alt=""></span>
    <span class="pn">${s.name}</span>
    <span class="wind-tag" title="${WIND_EN[wind]} seat">${WINDS_CJK[wind]}</span>
    ${i === game.dealer ? `<span class="dealer-tag" title="Dealer">Dealer</span>` : ""}
    <span class="score">${fmt(s.score)}</span></div>`;
}

/** A meld; concealed kongs show their outer two tiles face down. */
export function meldHTML(m, rot) {
  const tiles = m.tiles.map((t, k) => tileEl(m.concealed && (k === 0 || k === 3) ? FACE_DOWN : t, rot));
  return `<span class="meld" title="${m.type}">${tiles.join("")}</span>`;
}

function renderOpponent(game, i) {
  const s = game.seats[i];
  const rot = SEAT_ROTATION[i];
  const hand = game.reveal ? sortedTiles(s.hand) : s.hand.map(() => FACE_DOWN);
  const tiles = hand.map((t) => tileEl(t, rot)).join("");
  const melds = s.melds.map((m) => meldHTML(m, rot)).join("");
  $("seat" + i).innerHTML =
    plate(game, i) + `<div class="strip" aria-label="${s.name} holds ${s.hand.length} tiles">${tiles}${melds}</div>`;
}

function renderHuman(game) {
  const s = game.seats[HUMAN];
  const { list, drawnIdx } = game.handView();
  const live = game.isHumanTurn();
  const winTile = game.result?.winner === HUMAN ? game.result.tile : null;
  let winMarked = false;

  const hand = list
    .map((t, i) => {
      let cls = "htile";
      if (i === game.sel) cls += " sel";
      if (i === drawnIdx) cls += " drawn";
      if (winTile === t && !winMarked && game.phase === Phase.OVER) {
        winMarked = true;
        cls += " won";
      }
      const label =
        tileName(t) +
        (i === drawnIdx ? ", just drawn" : "") +
        (i === game.sel ? ", lifted: press again to discard" : "");
      return `<button type="button" class="${cls}" data-i="${i}" ${live ? "" : "disabled"} aria-label="${label}">${tileSVG(t)}</button>`;
    })
    .join("");

  const melds = s.melds.map((m) => meldHTML(m, 0)).join("");
  $("seat0").innerHTML = `<div class="bar" id="bar" aria-live="polite">${barHTML(game)}</div>
     <div class="mine">${plate(game, HUMAN)}<div class="hand${live ? " live" : ""}" id="hand">${hand}</div>${melds ? `<div class="mymelds">${melds}</div>` : ""}</div>`;
}

const button = (act, label, { cls = "", data = "" } = {}) =>
  `<button type="button" class="btn${cls ? " " + cls : ""}" data-act="${act}"${data}>${label}</button>`;

/** The status line and action buttons above the human's hand. */
function barHTML(game) {
  if (game.phase === Phase.OVER) {
    const r = game.result;
    const msg =
      r.type === "draw"
        ? "The wall ran out. No one wins this hand."
        : `<b>${PLAYER_NAMES[r.winner]}</b> won this hand.`;
    return (
      `<span class="msg">${msg}</span>` + button("result", "Result") + button("next", "Next hand", { cls: "primary" })
    );
  }

  if (game.phase === Phase.CLAIM) {
    const o = game.pending[HUMAN];
    const { seat, tile } = game.last;
    let b = `<span class="msg"><b>${PLAYER_NAMES[seat]}</b> threw ${tileName(tile)}</span>`;
    if (o.ron) b += button("ron", "Win!", { cls: "win" });
    if (o.kong) b += button("kong", `Kong ${miniTiles([tile, tile, tile, tile])}`);
    if (o.pung) b += button("pung", `Pung ${miniTiles([tile, tile, tile])}`);
    o.chows.forEach((pr, k) => {
      b += button("chow", `Chow ${miniTiles(sortedTiles([...pr, tile]))}`, { data: ` data-k="${k}"` });
    });
    return b + button("pass", "Pass", { cls: "primary" });
  }

  if (game.isHumanTurn()) {
    let b = "";
    if (game.canSelfDraw(HUMAN)) b += button("tsumo", "Win!", { cls: "win" });
    game.kongOptions(HUMAN).forEach((k, i) => {
      b += button("mykong", `Kong ${miniTiles([k.t, k.t, k.t, k.t])}`, { data: ` data-k="${i}"` });
    });
    if (game.sel >= 0) {
      const t = game.handView().list[game.sel];
      return (
        `<span class="msg">Tap again to discard</span>` +
        b +
        button("discard", `Discard ${miniTiles([t])}`, { cls: "primary" })
      );
    }
    return `<span class="msg"><b>Your turn.</b> Pick a tile to discard.</span>` + b;
  }

  const ready = game.shantenOf(HUMAN) === 0 ? ` <span class="chip">One tile from winning</span>` : "";
  return `<span class="msg">${PLAYER_NAMES[game.turn]} is thinking…</span>${ready}`;
}

/** Four discard pools around the wind dial. */
function renderCenter(game) {
  const pools = [0, 1, 2, 3]
    .map((i) => {
      const d = game.seats[i].discards;
      const isLast = (k) => game.last?.seat === i && k === d.length - 1;
      return `<div class="dz dz${i}" aria-label="${PLAYER_NAMES[i]}'s discards">${d
        .map((t, k) => tileEl(t, SEAT_ROTATION[i], isLast(k) ? "last" : ""))
        .join("")}</div>`;
    })
    .join("");

  const dials = [0, 1, 2, 3]
    .map((i) => {
      const on = game.phase !== Phase.OVER && game.turn === i;
      const w = game.seatWind(i);
      return `<span class="dial dial${i}${on ? " on" : ""}" title="${PLAYER_NAMES[i]}: ${WIND_EN[w]}">${WINDS_CJK[w]}</span>`;
    })
    .join("");

  $("center").innerHTML =
    pools +
    `<div class="info">${dials}<div class="mid">` +
    `<span class="pw" title="${WIND_EN[game.prevailing]} round">${WINDS_CJK[game.prevailing]}</span><span class="lbl">round</span>` +
    `<span class="wall" title="Tiles left in the wall">${game.wall.length}</span><span class="lbl">left</span>` +
    `</div></div>`;
}

/** @param {import("../game/Game.js").Game} game */
export function render(game) {
  for (let i = 1; i < 4; i++) renderOpponent(game, i);
  renderCenter(game);
  renderHuman(game);
  $("roundStat").textContent = `${WIND_EN[game.prevailing]} ${game.dealerIdx + 1}`;
  $("scoreStat").textContent = fmt(game.seats[HUMAN].score);
}
