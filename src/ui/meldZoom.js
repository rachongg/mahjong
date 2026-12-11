/**
 * Tap another player's claimed set (Pung, Chow or Kong) to see it up close: a bigger copy pops
 * up beside it. Tap the set again, anywhere else, or press Escape to close it.
 *
 * The copy lives outside the table, so it stays open while the table re-renders underneath.
 */
import { tileEl } from "./tileArt.js";
import { esc } from "./dom.js";

const NAMES = { pung: "Pung", chow: "Chow", kong: "Kong" };
const MARGIN = 8; // px kept clear of the screen edges

export function enableMeldZoom() {
  /** @type {HTMLElement | null} */ let pop = null;
  /** the set it shows, to tell "tap the same one again" from "tap another" */
  let key = "";

  function close() {
    pop?.remove();
    pop = null;
    key = "";
  }

  /** @param {HTMLElement} meld */
  function open(meld) {
    close();
    const tiles = meld.dataset.tiles.split(" ").map(Number);
    pop = document.createElement("div");
    pop.className = "meld-zoom";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", `${meld.dataset.owner}'s ${NAMES[meld.dataset.type]}`);
    pop.innerHTML =
      `<div class="meld-zoom-title">${esc(meld.dataset.owner)}'s <b>${NAMES[meld.dataset.type]}</b></div>` +
      `<div class="meld-zoom-tiles">${tiles.map((t) => tileEl(t)).join("")}</div>`;
    document.body.append(pop);
    key = place(meld);
    pop.animate(
      [
        { opacity: 0, transform: "scale(0.6)" },
        { opacity: 1, transform: "scale(1)" },
      ],
      { duration: 160, easing: "cubic-bezier(0.2, 0.8, 0.3, 1.2)" },
    );
  }

  /** Centre the copy on the set, kept on screen. Returns where the set is, as its key. */
  function place(meld) {
    const r = meld.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const x = Math.min(Math.max(r.left + r.width / 2 - w / 2, MARGIN), innerWidth - w - MARGIN);
    const y = Math.min(Math.max(r.top + r.height / 2 - h / 2, MARGIN), innerHeight - h - MARGIN);
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    pop.style.transformOrigin = `${r.left + r.width / 2 - x}px ${r.top + r.height / 2 - y}px`;
    return `${Math.round(r.left)},${Math.round(r.top)}`;
  }

  // Capture, so this runs before the table's own tap handlers.
  document.addEventListener(
    "click",
    (e) => {
      const meld = e.target.closest?.(".meld.zoomable");
      const r = meld?.getBoundingClientRect();
      // A new set opens; anything else (the same set, the big copy, elsewhere) closes.
      if (meld && key !== `${Math.round(r.left)},${Math.round(r.top)}`) open(meld);
      else close();
    },
    true,
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pop) return close();
    const meld = e.target.closest?.(".meld.zoomable");
    if (meld && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      meld.click();
    }
  });

  // The layout changed under it: close rather than float in the wrong place.
  addEventListener("resize", close);
}
