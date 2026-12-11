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
        const lifted = state.hand.sel >= 0 ? list[state.hand.sel] : null;
        const [t] = list.splice(action.from, 1);
        list.splice(action.to, 0, t);
        const sel = lifted == null ? -1 : state.hand.sel === action.from ? action.to : list.indexOf(lifted);
        state = { ...state, hand: { ...state.hand, list, sel, drawnIdx: -1, arranged: true } };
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
