/** Wires DOM events to game actions. */
import { $ } from "./dom.js";
import { showResult, openOverlay, closeOverlay } from "./overlays.js";
import { toggleTheme } from "./theme.js";

/** @param {import("../game/Game.js").Game} game */
export function bindInput(game) {
  $("seat0").addEventListener("click", (e) => {
    const tileBtn = e.target.closest(".htile");
    if (tileBtn) {
      const i = Number(tileBtn.dataset.i);
      const hadFocus = tileBtn === document.activeElement;
      game.tapTile(i);
      // The hand was re-rendered: keep keyboard focus on the same tile.
      if (hadFocus && game.sel === i) document.querySelector(`.htile[data-i="${i}"]`)?.focus();
      return;
    }

    const b = e.target.closest("[data-act]");
    if (!b) return;
    const k = Number(b.dataset.k);
    switch (b.dataset.act) {
      case "next":
        return game.nextHand();
      case "result":
        return showResult(game);
      case "ron":
      case "kong":
      case "pung":
      case "chow":
      case "pass":
        return game.answerClaim(b.dataset.act, k);
      case "tsumo":
        return game.declareSelfDraw();
      case "mykong":
        return game.declareKong(k);
      case "discard":
        return game.discardSelected();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeOverlay("help");
      closeOverlay("result");
    }
  });

  $("viewBtn").addEventListener("click", () => closeOverlay("result"));
  $("nextBtn").addEventListener("click", () => game.nextHand());
  $("helpBtn").addEventListener("click", () => openOverlay("help", "helpClose"));
  $("helpClose").addEventListener("click", () => closeOverlay("help"));
  $("newGameBtn").addEventListener("click", () => {
    closeOverlay("help");
    game.newGame();
  });
  $("themeBtn").addEventListener("click", toggleTheme);

  // Click on the dimmed backdrop closes an overlay.
  for (const id of ["help", "result"]) {
    $(id).addEventListener("click", (e) => {
      if (e.target.id === id) closeOverlay(id);
    });
  }
}
