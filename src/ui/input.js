/** Wires DOM events to table actions. */
import { $ } from "./dom.js";
import { showResult, openOverlay, closeOverlay } from "./overlays.js";
import { focusTileAfterRender } from "./render.js";
import { toggleTheme } from "./theme.js";
import { soundOn, setSound, unlockAudio, play } from "./sound.js";

const CLAIMS = new Set(["ron", "kong", "pung", "chow", "pass"]);

/**
 * @param {ReturnType<typeof import("../client/app.js").createApp>} app
 * @param {{ newGame(): void }} options what the help card's "New game" button does
 */
export function bindInput(app, { newGame }) {
  const onClick = (e) => {
    const tileBtn = e.target.closest(".htile");
    if (tileBtn) return app.act({ type: "tap", i: Number(tileBtn.dataset.i) });

    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    const k = b.dataset.k == null ? undefined : Number(b.dataset.k);
    if (CLAIMS.has(act)) return app.act({ type: "claim", choice: act, k });
    switch (act) {
      case "next":
        return app.act({ type: "next" });
      case "result":
        return showResult(app.state);
      case "tsumo":
        return app.act({ type: "tsumo" });
      case "mykong":
        return app.act({ type: "kong", k });
      case "sort":
        return app.act({ type: "sort" });
    }
  };
  $("seat0").addEventListener("click", onClick);
  $("winBanner").addEventListener("click", onClick);

  // Keyboard rearranging: Shift + Left/Right moves the focused tile.
  $("seat0").addEventListener("keydown", (e) => {
    const tileBtn = e.target.closest(".htile");
    if (!tileBtn || !e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const from = Number(tileBtn.dataset.i);
    const to = from + (e.key === "ArrowLeft" ? -1 : 1);
    const list = app.state?.hand.list ?? [];
    if (to < 0 || to >= list.length) return;
    focusTileAfterRender(to);
    app.act({ type: "move", from, to, tile: list[from] });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeOverlay("help");
      closeOverlay("result");
      closeOverlay("online");
    }
  });

  $("viewBtn").addEventListener("click", () => closeOverlay("result"));
  $("nextBtn").addEventListener("click", () => {
    closeOverlay("result");
    app.act({ type: "next" });
  });
  $("helpBtn").addEventListener("click", () => openOverlay("help", "helpClose"));
  $("helpClose").addEventListener("click", () => closeOverlay("help"));
  $("newGameBtn").addEventListener("click", () => {
    closeOverlay("help");
    newGame();
  });
  $("themeBtn").addEventListener("click", toggleTheme);

  // Sound: browsers only allow audio after a tap or key press, so start it on the first one.
  const soundBtn = $("soundBtn");
  const showSound = () => {
    soundBtn.setAttribute("aria-pressed", String(soundOn()));
    soundBtn.setAttribute(
      "aria-label",
      soundOn() ? "Sound effects on: tap to mute" : "Sound effects off: tap to turn on",
    );
  };
  showSound();
  for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, unlockAudio, { capture: true });
  soundBtn.addEventListener("click", () => {
    setSound(!soundOn());
    showSound();
    play("place"); // a tile sound to say sound is back on
  });

  // Click on the dimmed backdrop closes an overlay.
  for (const id of ["help", "result", "online"]) {
    $(id).addEventListener("click", (e) => {
      if (e.target.id === id) closeOverlay(id);
    });
  }
}
