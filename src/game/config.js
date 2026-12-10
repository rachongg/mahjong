/** Seat 0 is always the human; seats 1–3 go counterclockwise (right, across, left). */
export const PLAYER_NAMES = ["You", "Mochi", "Tofu", "Biscuit"];
export const HUMAN = 0;
export const SEATS = 4;
export const HAND_SIZE = 13;
export const START_POINTS = 1000;

/** Timings in ms. */
export const TIMING = {
  botThink: 650,
  claimWindowAfterHuman: 450,
  claimWindowAfterBot: 380,
  calloutVisible: 1600,
  resultAfterWin: 900,
  resultAfterDraw: 600,
};

/** @enum {string} */
export const Phase = {
  IDLE: "idle",
  /** `turn` must discard (may also win or kong). */
  DISCARD: "discard",
  /** The human may claim the last discard. */
  CLAIM: "claim",
  /** Waiting for claims to resolve. */
  WAIT: "wait",
  /** Hand finished; `result` is set. */
  OVER: "over",
};
