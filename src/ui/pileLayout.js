/**
 * Sizes the discard pile's tiles to be as big as the free space in the middle of the table allows,
 * for the number of tiles currently in it, between MIN_TILE and MAX_TILE. As the pile fills the
 * tiles shrink to fit; once they'd have to go below MIN_TILE, they stay at MIN_TILE and the pile
 * scrolls instead (kept scrolled to the newest discard), so tiles never get too small to read.
 *
 * The free space is: the width between the left and right players, and the height of the middle
 * row of the table plus any unused height on the screen. The pile is given that whole height from
 * the start, so the table never changes size during a hand.
 */
import { $ } from "./dom.js";

const GAP = 1; // px between pile tiles (matches .center gap)
export const MAX_TILE = 58; // px
export const MIN_TILE = 30; // px; below this the pile scrolls rather than shrinking further
const STEP = 0.5;
/** Size for at least this many tiles, so tiles don't start huge and shrink after every discard. */
const MIN_COUNT = 24;

const num = (v) => parseFloat(v) || 0;

/**
 * Largest tile width (and its column count) that fits `n` tiles in a `width` × `height` box.
 * `fits` is false when even MIN_TILE doesn't fit, meaning the pile has to scroll.
 */
export function bestTileSize(n, width, height) {
  for (let d = MAX_TILE; d >= MIN_TILE; d -= STEP) {
    const cols = Math.floor((width + GAP) / (d + GAP));
    if (cols < 1) continue;
    const rows = Math.ceil(n / cols);
    if (rows * ((d * 4) / 3 + GAP) - GAP <= height) return { d, cols, fits: true };
  }
  return { d: MIN_TILE, cols: Math.max(1, Math.floor((width + GAP) / (MIN_TILE + GAP))), fits: false };
}

let lastCount = 0;

export function fitPile() {
  const center = $("center");
  const table = $("table");
  const left = $("seat3");
  const right = $("seat1");

  const ts = getComputedStyle(table);
  const contentWidth = table.clientWidth - num(ts.paddingLeft) - num(ts.paddingRight);
  // The middle column is centered, so it gets the width left over after the wider side player, twice.
  const sideWidth = Math.max(left.getBoundingClientRect().width, right.getBoundingClientRect().width);
  const width = contentWidth - 2 * sideWidth - 2 * num(ts.columnGap);

  const rowHeight = Math.max(left.offsetHeight, right.offsetHeight, center.offsetHeight);
  const bs = getComputedStyle(document.body);
  const pageHeight = document.querySelector(".wrap").offsetHeight + num(bs.paddingTop) + num(bs.paddingBottom);
  const spare = window.innerHeight - pageHeight;
  // Never shorter than the side players' columns, which set the middle row's height anyway.
  const height = Math.max(Math.floor(rowHeight + spare), left.offsetHeight, right.offsetHeight);

  const count = center.children.length;
  const { d, fits, cols: fitCols } = bestTileSize(Math.max(count, MIN_COUNT), width, height);
  let cols = fitCols;

  center.classList.toggle("scrolls", !fits);
  // The pile always takes its full height, empty or not, so the table is the same size all hand
  // long instead of growing as discards pile up.
  center.style.height = `${height}px`;
  let scrollbar = 0;
  if (!fits) {
    // Leave room for the scrollbar (zero where scrollbars overlay the content, as on macOS).
    scrollbar = center.offsetWidth - center.clientWidth;
    cols = Math.max(1, Math.floor((width - scrollbar + GAP) / (d + GAP)));
  }

  center.style.setProperty("--d", `${d}px`);
  // Only as wide as the first row, so the first few discards sit in the middle of the table
  // instead of at the left edge of an empty box. Once a row is full, new rows fill left to right.
  const firstRow = Math.max(1, Math.min(cols, count));
  center.style.width = `${firstRow * (d + GAP) - GAP + scrollbar}px`;

  // Keep the newest discard in view whenever one is added.
  if (!fits && count > lastCount) center.scrollTop = center.scrollHeight;
  lastCount = count;
}
