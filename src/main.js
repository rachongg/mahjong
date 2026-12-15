import { createApp } from "./client/app.js";
import { createLocalTable } from "./client/tables.js";
import { createView } from "./ui/render.js";
import { renderStaticArt, openOverlay, closeOverlay } from "./ui/overlays.js";
import { bindInput } from "./ui/input.js";
import { enableHandDrag } from "./ui/drag.js";
import { enableMeldZoom } from "./ui/meldZoom.js";
import { initLobby } from "./ui/lobby.js";
import { storage } from "./ui/storage.js";
import { fitPile } from "./ui/pileLayout.js";

const SEEN_KEY = "mahjong-seen";

const app = createApp();
const view = createView(app);
app.on("change", view.update);
app.on("handstart", () => closeOverlay("result"));
// When a hand ends the table celebrates and shows a banner (see celebrate in ui/render.js); the
// result card with the winning hand opens from its "See winning hand" button.

/** A fresh game against the cats on this device. */
function playLocal() {
  const table = createLocalTable(app.emit);
  app.use(table);
  table.newGame();
}

renderStaticArt();
bindInput(app, { newGame: playLocal });
enableHandDrag(app, view);
enableMeldZoom();
// The pile's tile size depends on the space available, so refit when that changes.
window.addEventListener("resize", fitPile);
document.fonts?.ready.then(fitPile);

playLocal();
initLobby(app, { playLocal });

const firstVisit = !storage.get(SEEN_KEY);
storage.set(SEEN_KEY, "1");
if (firstVisit && document.querySelector(".overlay:not([hidden])") == null) openOverlay("help");
