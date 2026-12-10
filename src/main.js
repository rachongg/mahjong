import { Game } from "./game/Game.js";
import { render } from "./ui/render.js";
import { showResult, renderStaticArt, openOverlay, closeOverlay } from "./ui/overlays.js";
import { bindInput } from "./ui/input.js";
import { storage } from "./ui/storage.js";

const SEEN_KEY = "mahjong-seen";

const game = new Game();
game.on("change", () => render(game));
game.on("handstart", () => closeOverlay("result"));
game.on("result", () => showResult(game));

renderStaticArt();
bindInput(game);

const firstVisit = !storage.get(SEEN_KEY);
storage.set(SEEN_KEY, "1");
game.newGame();
if (firstVisit) openOverlay("help");
