/** The two kinds of table the app can show. */
import { Game } from "../game/Game.js";
import { dispatch } from "../game/actions.js";
import { HUMAN } from "../game/config.js";

/** You against three cats, entirely in this browser. */
export function createLocalTable(emit) {
  const game = new Game();
  let state = null;
  let live = true;
  game.on("change", () => {
    if (!live) return;
    state = game.view(HUMAN);
    emit("change");
  });
  game.on("handstart", () => live && emit("handstart"));
  game.on("result", () => live && emit("result"));
  return {
    online: false,
    get state() {
      return state;
    },
    act: (action) => dispatch(game, HUMAN, action),
    newGame: () => game.newGame(),
    stop() {
      live = false;
      game.stop();
    },
  };
}

/** A table hosted by the server: moves are sent there, and it sends back your view. */
export function createOnlineTable(send, emit) {
  let state = null;
  return {
    online: true,
    get state() {
      return state;
    },
    act(action) {
      send({ type: "act", action });
      // Show a rearrangement straight away rather than waiting for the round trip.
      if (action.type === "move" && state) {
        const list = state.hand.list.slice();
        const { drawnIdx } = state.hand;
        const lifted = state.hand.sel >= 0 ? list[state.hand.sel] : null;
        // As the server does (Game#moveTile): the drawn tile stays apart unless it's the one moved.
        const movingDrawn = drawnIdx >= 0 && action.from === drawnIdx;
        const to = drawnIdx >= 0 && !movingDrawn ? Math.min(action.to, drawnIdx - 1) : action.to;
        const [t] = list.splice(action.from, 1);
        list.splice(to, 0, t);
        const sel = lifted == null ? -1 : state.hand.sel === action.from ? to : list.indexOf(lifted);
        const nextDrawn = movingDrawn ? -1 : drawnIdx;
        state = { ...state, hand: { ...state.hand, list, sel, drawnIdx: nextDrawn, arranged: true } };
        emit("change");
      }
    },
    receive(next) {
      state = next;
      emit("change");
    },
    event: (name) => emit(name),
    stop() {},
  };
}
