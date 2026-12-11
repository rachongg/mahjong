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
   *   active: boolean, tiles: HTMLElement[], centers: number[], step: number }} */
  let drag = null;
  let suppressClick = false;

  /** Where the dragged tile would land if dropped at viewport x. */
  const targetIndex = (x) => drag.centers.filter((c, k) => k !== drag.from && c < x).length;

  function start() {
    const hand = $("hand");
    drag.active = true;
    drag.tiles = [...hand.querySelectorAll(".htile")];
    drag.centers = drag.tiles.map((t) => {
      const r = t.getBoundingClientRect();
      return r.left + r.width / 2;
    });
    const row = hand.querySelector(".rack") ?? hand;
    drag.step = drag.el.getBoundingClientRect().width + (parseFloat(getComputedStyle(row).columnGap) || 0);
    view.hold();
    hand.classList.add("dragging");
    drag.el.classList.add("dragged");
    drag.el.setPointerCapture?.(drag.id);
  }

  function move(e) {
    const dx = e.clientX - drag.x0;
    drag.el.style.transform = `translate(${dx}px, -12%)`;
    const to = targetIndex(e.clientX);
    drag.tiles.forEach((tile, k) => {
      if (k === drag.from) return;
      let shift = 0;
      if (drag.from < to && k > drag.from && k <= to) shift = -drag.step;
      if (drag.from > to && k >= to && k < drag.from) shift = drag.step;
      tile.style.transform = shift ? `translateX(${shift}px)` : "";
    });
  }

  function finish(e, drop) {
    if (!drag.active) {
      drag = null;
      return;
    }
    const { from, tile, tiles, el } = drag;
    const to = targetIndex(e.clientX);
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
