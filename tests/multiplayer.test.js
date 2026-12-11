import { describe, it, expect } from "vitest";
import { Game } from "../src/game/Game.js";
import { dispatch } from "../src/game/actions.js";
import { Phase } from "../src/game/config.js";
import { FACE_DOWN } from "../src/core/tiles.js";
import { parse, seededRandom, fakeScheduler } from "./helpers.js";

const PEOPLE = [
  { name: "Ana", bot: false },
  { name: "Mochi", bot: true },
  { name: "Ben", bot: false },
  { name: "Tofu", bot: true },
];

function makeGame(players = PEOPLE, seed = 1) {
  const timers = fakeScheduler();
  const game = new Game({ schedule: timers.schedule, random: seededRandom(seed) });
  game.newGame(players);
  return { game, timers };
}

describe("a table with several people", () => {
  it("seats people and bots where they were asked to sit", () => {
    const { game } = makeGame();
    expect(game.seats.map((s) => [s.name, s.bot])).toEqual(PEOPLE.map((p) => [p.name, p.bot]));
    expect(game.isTurnOf(0)).toBe(true);
    expect(game.isTurnOf(2)).toBe(false);
  });

  it("only lets the person whose turn it is play", () => {
    const { game } = makeGame();
    dispatch(game, 2, { type: "tap", i: 0 });
    dispatch(game, 2, { type: "tap", i: 0 });
    expect(game.discards).toEqual([]);
    dispatch(game, 0, { type: "tap", i: 0 });
    dispatch(game, 0, { type: "tap", i: 0 });
    expect(game.discards).toHaveLength(1);
  });

  it("keeps each person's arrangement and lifted tile separate", () => {
    const { game } = makeGame();
    dispatch(game, 2, { type: "move", from: 0, to: 4 });
    expect(game.seats[2].order).not.toBe(null);
    expect(game.seats[0].order).toBe(null);
    dispatch(game, 0, { type: "tap", i: 1 });
    expect(game.seats[0].sel).toBe(1);
    expect(game.seats[2].sel).toBe(-1);
  });

  it("ignores malformed or out-of-range actions", () => {
    const { game } = makeGame();
    const before = JSON.stringify(game.view(0));
    for (const a of [
      null,
      "tap",
      { type: "tap", i: 99 },
      { type: "tap", i: "0" },
      { type: "kong", k: 5 },
      { type: "claim", choice: "ron" },
      { type: "move", from: -1, to: 2 },
      { type: "nope" },
    ]) {
      dispatch(game, 0, a);
    }
    dispatch(game, 9, { type: "tap", i: 0 });
    const after = JSON.stringify(game.view(0));
    expect(after.replace(/"age":\d+/, "")).toBe(before.replace(/"age":\d+/, ""));
  });

  it("waits for every person who can claim, then gives the discard to the best claim", () => {
    const { game, timers } = makeGame();
    const fiveCoin = parse("5p")[0];
    game.seats[0].hand = parse("55p 19m 19s 1234z 9p");
    game.seats[2].hand = parse("55p 123m 456m 789s 1z");
    game.seats[1].hand = parse("5p 1z 2z 3z 4z 5z 6z 7z 1m 9m 1s 9s 1p 9p");
    game.drawn = null;
    game.discard(1, fiveCoin);

    expect(game.phase).toBe(Phase.CLAIM);
    expect(game.awaitingClaim(0)).toBe(true);
    expect(game.awaitingClaim(2)).toBe(true);
    expect(timers.size).toBe(0);

    dispatch(game, 2, { type: "claim", choice: "pung" });
    expect(game.phase).toBe(Phase.CLAIM); // still waiting on seat 0
    expect(game.view(2).othersDeciding).toBe(true);
    expect(game.view(0).claim.pung).toBe(true);

    dispatch(game, 0, { type: "claim", choice: "pass" });
    expect(game.seats[2].melds[0]).toMatchObject({ type: "pung", claimed: fiveCoin });
    expect(game.isTurnOf(2)).toBe(true);
  });

  it("refuses a claim that wasn't on offer", () => {
    const { game } = makeGame();
    game.seats[0].hand = parse("55p 19m 19s 1234z 9p");
    game.seats[1].hand.push(parse("5p")[0]);
    game.drawn = null;
    game.discard(1, parse("5p")[0]);
    dispatch(game, 0, { type: "claim", choice: "ron" });
    dispatch(game, 0, { type: "claim", choice: "chow" });
    expect(game.awaitingClaim(0)).toBe(true);
  });

  it("hides other people's hands, and shows them once the hand is over", () => {
    const { game } = makeGame();
    const v = game.view(2);
    expect(v.me).toBe(2);
    expect(v.seats[2].tiles).toEqual(game.seats[2].hand);
    expect(v.seats[0].tiles).toEqual(game.seats[0].hand.map(() => FACE_DOWN));
    expect(v.seats[1].tiles.every((t) => t === FACE_DOWN)).toBe(true);
    expect(typeof v.wall).toBe("number"); // only how many tiles are left
    expect(JSON.stringify(v)).not.toContain('"pending"');

    game.exhaustiveDraw();
    expect(game.view(2).seats[0].tiles).toEqual(game.seats[0].hand);
  });

  it("deals the next hand once every person is ready", () => {
    const { game } = makeGame();
    game.exhaustiveDraw();
    const gen = game.gen;
    dispatch(game, 0, { type: "next" });
    expect(game.gen).toBe(gen);
    expect(game.view(0).readyNext).toBe(true);
    expect(game.view(0).waitingFor).toEqual(["Ben"]);
    dispatch(game, 2, { type: "next" });
    expect(game.gen).toBe(gen + 1);
    expect(game.phase).toBe(Phase.DISCARD);
  });
});

describe("a seat changing hands", () => {
  it("lets a bot finish a turn for someone who left", () => {
    const { game, timers } = makeGame();
    game.setBot(0, true);
    expect(timers.size).toBe(1);
    timers.runNext();
    expect(game.discards).toHaveLength(1);
  });

  it("answers a pending claim for someone who left", () => {
    const { game } = makeGame();
    game.seats[0].hand = parse("55p 19m 19s 1234z 9p");
    game.seats[1].hand.push(parse("5p")[0]);
    game.drawn = null;
    game.discard(1, parse("5p")[0]);
    expect(game.phase).toBe(Phase.CLAIM);
    game.setBot(0, true);
    expect(game.phase).not.toBe(Phase.CLAIM);
  });

  it("gives the seat back to the person without the bot moving for them", () => {
    const { game, timers } = makeGame();
    game.setBot(0, true); // schedules the bot's turn
    game.setBot(0, false); // ...but they're back before it runs
    timers.runNext();
    expect(game.discards).toEqual([]);
    expect(game.isTurnOf(0)).toBe(true);
  });

  it("deals on without someone who left after the hand ended", () => {
    const { game } = makeGame();
    game.exhaustiveDraw();
    dispatch(game, 0, { type: "next" });
    const gen = game.gen;
    game.setBot(2, true);
    expect(game.gen).toBe(gen + 1);
  });

  it("doesn't deal again when there's nobody left at the table", () => {
    const { game } = makeGame();
    game.exhaustiveDraw();
    game.setBot(0, true);
    game.setBot(2, true);
    expect(game.phase).toBe(Phase.OVER);
  });

  it("plays a whole hand with two people (played by bot brains) to the end", async () => {
    const { chooseClaim, chooseDiscard } = await import("../src/game/bot.js");
    for (const seed of [1, 2, 3, 4, 5]) {
      const { game, timers } = makeGame(PEOPLE, seed);
      for (let step = 0; step < 5000 && game.phase !== Phase.OVER; step++) {
        const asked = [0, 2].find((p) => game.awaitingClaim(p));
        const mover = [0, 2].find((p) => game.isTurnOf(p));
        if (asked !== undefined) {
          const c = chooseClaim(game, asked, game.pending[asked], game.last.tile);
          const k = c?.type === "chow" ? game.pending[asked].chows.indexOf(c.tiles) : 0;
          dispatch(game, asked, { type: "claim", choice: c ? c.type : "pass", k });
        } else if (mover !== undefined) {
          if (game.canSelfDraw(mover)) dispatch(game, mover, { type: "tsumo" });
          else game.discard(mover, chooseDiscard(game, mover));
        } else if (!timers.runNext()) throw new Error(`Stuck in ${game.phase}`);
      }
      expect(game.phase).toBe(Phase.OVER);
    }
  });
});
