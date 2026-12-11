/**
 * Player actions as plain data, so the same moves can come from a click on this device or over
 * the network. `dispatch` checks the shape; the Game checks whether the move is allowed.
 *
 * @typedef {{ type: "tap", i: number }
 *   | { type: "move", from: number, to: number, tile?: number }
 *   | { type: "sort" } | { type: "discard" } | { type: "tsumo" }
 *   | { type: "kong", k: number }
 *   | { type: "claim", choice: "ron" | "kong" | "pung" | "chow" | "pass", k?: number }
 *   | { type: "next" }} Action
 */

const int = (n) => (Number.isInteger(n) ? n : -1);

/**
 * Apply `action` for `seat`. Anything malformed or not allowed right now is ignored.
 * @param {import("./Game.js").Game} game
 * @param {Action} action
 */
export function dispatch(game, seat, action) {
  if (!action || typeof action !== "object" || !game.seats[seat]) return;
  switch (action.type) {
    case "tap":
      return game.tapTile(seat, int(action.i));
    case "move":
      return game.moveTile(seat, int(action.from), int(action.to), Number.isInteger(action.tile) ? action.tile : null);
    case "sort":
      return game.sortHand(seat);
    case "discard":
      return game.discardSelected(seat);
    case "tsumo":
      return game.declareSelfDraw(seat);
    case "kong":
      return game.declareKong(seat, int(action.k));
    case "claim":
      return game.answerClaim(seat, String(action.choice), action.k == null ? 0 : int(action.k));
    case "next":
      return game.readyNext(seat);
  }
}
