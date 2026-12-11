/**
 * Drag tiles in your hand to rearrange them (mouse, touch or pen). A short press-and-release
 * is still a normal tap; movement past a small threshold turns it into a drag.
 */
import { $ } from "./dom.js";
import { Phase } from "../game/config.js";

const DRAG_THRESHOLD = 6; // px before a press becomes a drag

/**
 * @param {{ state: any, act(a: object): void }} app
 * @param {{ hold(): void, release(): void }} view
 */
export function enableHandDrag(app, view) {
  const seat = $("seat0");
  /** @type {null | { id: number, el: HTMLElement, from: number, tile: number, x0: number, y0: number,
   *   active: boolean, tiles: HTMLElement[], slots: {x: number, y: number}[], fixed: number }} */
  let drag = null;
  let suppressClick = false;

  /**
   * Where the dragged tile would land if dropped at viewport (x, y): the nearest tile spot. Spots
   * are where the tiles stand now, so this works for one row or two (phones) and the drawn tile.
   */
  function targetIndex(x, y) {
    let best = drag.from;
    let bestD = Infinity;
    drag.slots.forEach((c, k) => {
      if (k === drag.fixed) return; // the drawn tile's spot: rack tiles stay in the rack
      const d = Math.hypot(c.x - x, (c.y - y) * 1.5); // rows count a bit more than columns
      if (d < bestD) ((best = k), (bestD = d));
    });
    return best;
  }

  function start() {
    const hand = $("hand");
    drag.active = true;
    drag.tiles = [...hand.querySelectorAll(".htile")];
    const drawnAt = drag.tiles.findIndex((t) => t.classList.contains("drawn"));
    drag.fixed = drawnAt >= 0 && drawnAt !== drag.from ? drawnAt : -1;
    drag.slots = drag.tiles.map((t) => {
      const r = t.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    view.hold();
    hand.classList.add("dragging");
    drag.el.classList.add("dragged");
    drag.el.setPointerCapture?.(drag.id);
  }

  function move(e) {
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    drag.el.style.transform = `translate(${dx}px, calc(${dy}px - 12%))`;
    const to = targetIndex(e.clientX, e.clientY);
    // The tiles between where it was and where it'll go each slide one spot over.
    drag.tiles.forEach((tile, k) => {
      if (k === drag.from) return;
      let next = k;
      if (drag.from < to && k > drag.from && k <= to) next = k - 1;
      if (drag.from > to && k >= to && k < drag.from) next = k + 1;
      const a = drag.slots[k];
      const b = drag.slots[next];
      tile.style.transform = next !== k ? `translate(${b.x - a.x}px, ${b.y - a.y}px)` : "";
    });
  }

  function finish(e, drop) {
    if (!drag.active) {
      drag = null;
      return;
    }
    const { from, tile, tiles, el } = drag;
    const to = targetIndex(e.clientX, e.clientY);
    drag = null;
    suppressClick = true; // the pointerup of a drag must not also count as a tap
    tiles.forEach((t) => (t.style.transform = ""));
    el.classList.remove("dragged");
    $("hand").classList.remove("dragging");
    if (drop && to !== from) app.act({ type: "move", from, to, tile }); // re-renders while still held...
    view.release(); // ...so the hand is drawn once, here
  }

  seat.addEventListener("pointerdown", (e) => {
    suppressClick = false;
    const el = e.target.closest(".htile");
    const state = app.state;
    if (!el || e.button !== 0 || !state || state.phase === Phase.OVER) return;
    const from = Number(el.dataset.i);
    drag = { id: e.pointerId, el, from, tile: state.hand.list[from], x0: e.clientX, y0: e.clientY, active: false };
  });

  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_THRESHOLD) return;
      start();
    }
    move(e);
  });

  document.addEventListener("pointerup", (e) => {
    if (drag && e.pointerId === drag.id) finish(e, true);
  });
  document.addEventListener("pointercancel", (e) => {
    if (drag && e.pointerId === drag.id) finish(e, false);
  });

  // Swallow the click that follows a drag, before the tap handler sees it.
  seat.addEventListener(
    "click",
    (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
}
