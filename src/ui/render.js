/**
 * Draws the table from a state snapshot (Game#view): the table as one seat sees it. That seat is
 * always drawn at the bottom; the others go right, across and left in turn order.
 */
import { tileName, sortedTiles, FACE_DOWN } from "../core/tiles.js";
import { SEATS, Phase } from "../game/config.js";
import { tileEl, tileSVG, miniTiles } from "./tileArt.js";
import { $, esc } from "./dom.js";
import { fitPile } from "./pileLayout.js";
import { play, soundsFor } from "./sound.js";

const AVATAR_COLORS = ["var(--r7)", "var(--r6)", "var(--r2)", "var(--r1)"];
/** How tiles face at each spot around the table: you, right, across, left. */
export const SEAT_ROTATION = [0, 270, 180, 90];
const SPOT_NAMES = ["", "on your right", "across from you", "on your left"];
const AVATAR_SRC = "cat.png";

/** A seat's cat avatar, in that seat's color (the same at the table and in the lobby). */
export const avatarHTML = (seat) =>
  `<span class="ava" style="background:${AVATAR_COLORS[seat]}"><img src="${AVATAR_SRC}" alt=""></span>`;

/** Where seat `i` is drawn: 0 bottom (you), 1 right, 2 across, 3 left. */
const spot = (state, i) => (i - state.me + SEATS) % SEATS;
const nameOf = (state, i) => (i === state.me && !state.seats[i].away ? "You" : esc(state.seats[i].name));

function plate(state, i) {
  const s = state.seats[i];
  const active = state.phase !== Phase.OVER && state.turn === i;
  // The bubble is re-created on every render; a negative delay resumes its pop-in animation where
  // it left off instead of replaying it, so it doesn't blink when the turn moves.
  const call =
    state.callout?.seat === i
      ? `<span class="callout" style="animation-delay:-${state.callout.age}ms">${esc(state.callout.text)}</span>`
      : "";
  const away = s.away ? `<span class="away" title="A cat is playing until they're back">away</span>` : "";
  return `<div class="plate${active ? " active" : ""}${s.away ? " is-away" : ""}">${call}
    ${avatarHTML(i)}
    <span class="pn">${esc(s.name)}</span>${away}</div>`;
}

/**
 * A meld; concealed kongs show their outer two tiles face down. `owner` (another player's name)
 * makes it tappable to see it up close (meldZoom.js).
 */
export function meldHTML(m, rot, owner = "") {
  const shown = m.tiles.map((t, k) => (m.concealed && (k === 0 || k === 3) ? FACE_DOWN : t));
  const tiles = shown.map((t) => tileEl(t, rot)).join("");
  if (!owner) return `<span class="meld" title="${m.type}">${tiles}</span>`;
  const label = `${owner}'s ${m.type}: tap to see it up close`;
  return `<span class="meld zoomable" role="button" tabindex="0" aria-label="${esc(label)}" data-tiles="${shown.join(" ")}" data-type="${m.type}" data-owner="${esc(owner)}">${tiles}</span>`;
}

function renderOpponent(state, i) {
  const s = state.seats[i];
  const at = spot(state, i);
  const rot = SEAT_ROTATION[at];
  const hand = state.reveal ? sortedTiles(s.tiles) : s.tiles;
  const tiles = hand.map((t) => tileEl(t, rot)).join("");
  const melds = s.melds.map((m) => meldHTML(m, rot, s.name)).join("");
  const el = $("seat" + at);
  el.setAttribute("aria-label", `${s.name}, ${SPOT_NAMES[at]}`);
  el.innerHTML =
    plate(state, i) +
    `<div class="strip" aria-label="${esc(s.name)} holds ${s.tiles.length} tiles">${tiles}${melds}</div>`;
}

/** A hand tile to focus after the next render (keyboard rearranging), or null. */
let focusAfterRender = null;
export const focusTileAfterRender = (i) => (focusAfterRender = i);

function renderHuman(state) {
  const s = state.seats[state.me];
  const { list, drawnIdx, sel } = state.hand;
  const { live, pungable } = state;

  const tiles = list.map((t, i) => {
    let cls = "htile";
    if (i === sel) cls += " sel";
    if (i === drawnIdx) cls += " drawn";
    const glow = t === pungable;
    if (glow) cls += " glow";
    const label =
      tileName(t) +
      (i === drawnIdx ? ", just drawn" : "") +
      (i === sel ? ", lifted: press again to discard" : "") +
      (glow ? ", matches the discard: press to Pung" : "");
    // Tiles stay focusable and draggable even when they can't be played, so the hand can be
    // rearranged at any time; aria-disabled only says a tap won't play them.
    const playable = live || glow;
    return `<button type="button" class="${cls}" data-i="${i}" aria-disabled="${!playable}" aria-label="${label}">${tileSVG(t)}</button>`;
  });
  // Your 13 tiles stand on the rack; a freshly drawn tile waits beside it until you play.
  // An empty slot keeps the rack from shifting sideways when there's no drawn tile.
  const drawn = drawnIdx >= 0 ? tiles.splice(drawnIdx, 1)[0] : `<span class="drawn-slot" aria-hidden="true"></span>`;
  const hand = `<div class="rack">${tiles.join("")}</div>${drawn}`;

  // Re-rendering replaces the buttons: keep keyboard focus on the same spot in the hand.
  const focused = document.activeElement?.closest?.("#seat0 .htile");
  const refocus = focusAfterRender ?? (focused ? Number(focused.dataset.i) : null);
  focusAfterRender = null;

  const melds = s.melds.map((m) => meldHTML(m, 0)).join("");
  const sort =
    state.hand.arranged && state.phase !== Phase.OVER ? button("sort", "Sort tiles", { cls: "sort-btn" }) : "";
  $("seat0").innerHTML =
    `<div class="mine-top"><div class="me-tag">${plate(state, state.me)}${sort}</div><div class="bar" id="bar" aria-live="polite">${barHTML(state)}</div></div>
     <div class="mine"><div class="hand${live ? " live" : ""}" id="hand">${hand}</div>${melds ? `<div class="mymelds">${melds}</div>` : ""}</div>`;

  if (refocus != null) {
    const n = Math.min(refocus, list.length - 1);
    document.querySelector(`#seat0 .htile[data-i="${n}"]`)?.focus();
  }
}

const button = (act, label, { cls = "", data = "" } = {}) =>
  `<button type="button" class="btn${cls ? " " + cls : ""}" data-act="${act}"${data}>${label}</button>`;

/** "Mochi", "Mochi and Rae", "Mochi, Rae and Tofu" */
const listNames = (names) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** The status line and action buttons above your hand. */
function barHTML(state) {
  if (state.phase === Phase.OVER) {
    const r = state.result;
    const msg =
      r.type === "draw"
        ? "The wall ran out. No one wins this hand."
        : r.winner === state.me
          ? "<b>You</b> won this hand."
          : `<b>${nameOf(state, r.winner)}</b> won this hand.`;
    return `<span class="msg">${msg}</span>`;
  }

  const o = state.claim;
  if (o) {
    const { seat, tile } = state.last;
    const hint = o.pung ? ". Tap your glowing tiles to Pung, or Pass." : "";
    let b = `<span class="msg"><b>${nameOf(state, seat)}</b> threw ${tileName(tile)}${hint}</span>`;
    if (o.ron) b += button("ron", "Win!", { cls: "win" });
    if (o.kong) b += button("kong", `Kong ${miniTiles([tile, tile, tile, tile])}`, { cls: "outline claim" });
    if (o.pung) b += button("pung", `Pung ${miniTiles([tile, tile, tile])}`, { cls: "outline claim" });
    o.chows.forEach((pr, k) => {
      b += button("chow", `Chow ${miniTiles(sortedTiles([...pr, tile]))}`, {
        cls: "outline claim",
        data: ` data-k="${k}"`,
      });
    });
    return b + button("pass", "Pass");
  }

  if (state.live) {
    let b = "";
    if (state.canWin) b += button("tsumo", "Win!", { cls: "win" });
    state.kongs.forEach((k, i) => {
      b += button("mykong", `Kong ${miniTiles([k.t, k.t, k.t, k.t])}`, { data: ` data-k="${i}"` });
    });
    if (state.hand.sel >= 0) return `<span class="msg"><b>Tap it again</b> to discard it.</span>` + b;
    return `<span class="msg"><b>Your turn.</b> Pick a tile to discard.</span>` + b;
  }

  const ready = state.oneAway ? ` <span class="chip">One tile from winning</span>` : "";
  // Right after your own discard it's still nominally your turn while the others decide on claims.
  const who =
    state.turn === state.me || state.othersDeciding
      ? "Waiting for the others…"
      : `${nameOf(state, state.turn)} is thinking…`;
  return `<span class="msg">${who}</span>${ready}`;
}

/** Every discard in one shared pile, upright and in the order thrown; the newest is highlighted. */
/** The tiles currently drawn in the pile, so re-renders can leave them alone. */
let pileShown = [];

/**
 * Only touches the DOM when the pile changes. A new discard is appended (with the .last drop-in
 * animation); existing tiles are never re-created, so nothing re-animates when, say, the turn moves.
 * Anything else (a claimed tile leaving, a new hand) redraws the pile without animation.
 */
function renderCenter(state) {
  const d = state.discards;
  const center = $("center");
  const appended =
    center.children.length === pileShown.length &&
    pileShown.length <= d.length &&
    pileShown.every((t, k) => t === d[k]);
  if (appended) {
    if (d.length > pileShown.length) {
      center.insertAdjacentHTML(
        "beforeend",
        d
          .slice(pileShown.length)
          .map((t) => tileEl(t, 0, "last"))
          .join(""),
      );
    }
  } else {
    center.innerHTML = d.map((t) => tileEl(t, 0)).join("");
  }
  pileShown = d.slice();
}

/**
 * If this render adds exactly one discard to the pile, where it was thrown from: the tile you
 * lifted, or the middle of the thrower's tiles. Measured before the hands are redrawn.
 * @returns {DOMRect | null}
 */
function throwOrigin(state) {
  const d = state.discards;
  const oneMore =
    d.length === pileShown.length + 1 && pileShown.every((t, k) => t === d[k]) && state.last?.tile === d.at(-1);
  if (!oneMore) return null;
  const seat = $("seat" + spot(state, state.last.seat));
  if (state.last.seat === state.me) {
    const el = seat.querySelector(".htile.sel") ?? seat.querySelector(".htile.drawn") ?? seat.querySelector(".htile");
    return el ? el.getBoundingClientRect() : null;
  }
  // The middle of their row of tiles, one tile in size.
  const strip = seat.querySelector(".strip");
  const one = strip?.querySelector(".t");
  if (!one) return null;
  const r = strip.getBoundingClientRect();
  const size = Math.min(one.offsetWidth, one.offsetHeight);
  return new DOMRect(r.left + r.width / 2 - size / 2, r.top + r.height / 2 - (size * 2) / 3, size, (size * 4) / 3);
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

/**
 * Fly the newest pile tile from `from` (a rect) to where it now sits. A floating copy does the
 * flying, so the pile's scroll area can't clip it; the real tile appears when it lands.
 */
function animateThrow(from) {
  const tile = $("center").lastElementChild;
  if (!tile || reducedMotion.matches) return false;
  const to = tile.getBoundingClientRect();
  if (!to.width) return false;
  tile.classList.remove("last");
  const ghost = tile.cloneNode(true);
  ghost.classList.add("flying");
  Object.assign(ghost.style, {
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
  });
  document.body.append(ghost);
  tile.style.visibility = "hidden";
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const scale = Math.max(0.6, Math.min(from.width / to.width, 1.6));
  // One smooth glide to just above its spot (a touch larger, as if held up), then it drops in.
  const flight = ghost.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, easing: "cubic-bezier(0.45, 0, 0.55, 1)" },
      { transform: "translate(0, 0) scale(1.12)", offset: 0.82, easing: "ease-in" },
      { transform: "translate(0, 0) scale(1)" },
    ],
    { duration: 340 },
  );
  const land = () => {
    ghost.remove();
    tile.style.visibility = "";
  };
  flight.onfinish = land;
  flight.oncancel = land;
  return true;
}

export function render(state) {
  for (let i = 0; i < SEATS; i++) {
    $("seat" + spot(state, i)).classList.toggle("turn", state.phase !== Phase.OVER && state.turn === i);
  }
  const from = throwOrigin(state);
  for (let i = 0; i < SEATS; i++) if (i !== state.me) renderOpponent(state, i);
  renderCenter(state);
  renderHuman(state);
  renderWallCount(state);
  fitPile();
  celebrate(state);
  // The clack plays as the tile lands: at the end of its flight, or straight away without one.
  if (from) play("place", animateThrow(from) ? 0.32 : 0);
  soundsFor(state);
}

/** How many tiles are left to draw, in the table's top-left corner. */
function renderWallCount(state) {
  const n = state.wall ?? 0;
  const el = $("wallCount");
  el.innerHTML = `${tileSVG(FACE_DOWN)}<span><b>${n}</b> left</span>`;
  el.title = `${n} ${n === 1 ? "tile" : "tiles"} left to draw`;
  el.classList.toggle("low", n > 0 && n <= 10);
}

/* ---------- the end of a hand ---------- */

/** Time between one tile's lift and the next in the winner's wave. */
const WAVE_STEP = 55; // ms
const WAVE_LIFT = 480; // ms, one tile's lift and drop (matches .winner animation in table.css)
const JUMP_GAP = 120; // ms after the last tile lands
/** The hand that ended (so the banner is built once) and when its celebration started. */
let endedKey = "";
let endedAt = 0;

/**
 * When a hand ends: the winner's tiles lift one after another in a wave, then all jump together,
 * and a banner in the middle says who won, with buttons to see the winning hand and play on.
 * The table is redrawn often (a speech bubble going away, a player getting ready), which
 * replaces the tiles: each redraw starts their animations part way through (a negative delay),
 * so the wave carries on where it was instead of starting over.
 */
function celebrate(state) {
  const banner = $("winBanner");
  const r = state.phase === Phase.OVER ? state.result : null;
  for (let at = 0; at < SEATS; at++) $("seat" + at).classList.remove("winner");
  if (!r) {
    banner.hidden = true;
    endedKey = "";
    return;
  }

  const key = `${r.type}:${r.winner}:${r.from}:${r.tile}:${state.wall}`;
  if (key !== endedKey) {
    endedKey = key;
    endedAt = performance.now();
    banner.innerHTML = bannerHTML(state);
  } else {
    // Only the "Next hand" button or the waiting note changes while the banner is up.
    banner.querySelector(".win-next").innerHTML = nextHTML(state);
  }
  banner.hidden = false;
  if (r.type !== "win") return banner.style.removeProperty("--done-at");

  const seat = $("seat" + spot(state, r.winner));
  const tiles = seat.querySelectorAll(".htile, .mymelds .t, .strip .t");
  const jumpAt = (tiles.length - 1) * WAVE_STEP + WAVE_LIFT + JUMP_GAP;
  seat.classList.add("winner");
  seat.style.setProperty("--since", `${Math.round(performance.now() - endedAt)}ms`);
  seat.style.setProperty("--jump-at", `${jumpAt}ms`);
  tiles.forEach((t, k) => t.style.setProperty("--k", k));
  banner.style.setProperty("--done-at", `${jumpAt + 500}ms`);
}

function nextHTML(state) {
  return state.readyNext
    ? `<span class="chip">Waiting for ${esc(listNames(state.waitingFor))}…</span>`
    : button("next", "Next hand", { cls: "primary" });
}

function bannerHTML(state) {
  const r = state.result;
  if (r.type !== "win") {
    return `<h2>It's a draw</h2><p>The wall ran out before anyone finished a hand.</p>
      <div class="row"><span class="win-next">${nextHTML(state)}</span></div>`;
  }
  const title = r.winner === state.me ? "You win!" : `${esc(state.seats[r.winner].name)} won!`;
  return `<span class="win-cat">${avatarHTML(r.winner)}</span><h2>${title}</h2>
    <div class="row">${button("result", "See winning hand")}<span class="win-next">${nextHTML(state)}</span></div>`;
}

/**
 * Re-renders on demand, but can be held (while the player drags a tile) so the hand's DOM
 * isn't replaced mid-drag. Changes made while held are drawn on release.
 * @param {{ state: any }} app
 */
export function createView(app) {
  let held = false;
  let dirty = false;
  const draw = () => {
    if (app.state) render(app.state);
  };
  return {
    update() {
      if (held) dirty = true;
      else draw();
    },
    hold() {
      held = true;
    },
    release() {
      held = false;
      if (dirty) {
        dirty = false;
        draw();
      }
    },
  };
}
