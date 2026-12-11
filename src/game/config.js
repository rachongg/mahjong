/** Seat 0 is always the human; seats 1–3 go counterclockwise (right, across, left). */
export const PLAYER_NAMES = ["You", "Mochi", "Tofu", "Biscuit"];
export const HUMAN = 0;
export const SEATS = 4;
export const HAND_SIZE = 13;

/** Timings in ms. */
export const TIMING = {
  botThink: 650,
  /** Pause after every discard so everyone can see it and claim it (e.g. for a pung). */
  claimWindow: 1200,
  calloutVisible: 1600,
  resultAfterWin: 900,
  resultAfterDraw: 600,
};

/**
 * How often bots slip up, to keep the game easy-going. 0 = never, 1 = always.
 * Bots never miss a win. In a 600-hand simulation, a player who never makes mistakes wins
 * 27% of hands with these at 0, 38% at the values below, and 51% at 0.2 / 0.3.
 */
export const BOT_MISTAKES = {
  /** Chance of throwing a slightly worse tile than the best one. */
  discard: 0.1,
  /** Chance of passing on a Pung or Chow they'd normally take. */
  missClaim: 0.2,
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
