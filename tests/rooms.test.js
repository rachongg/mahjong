import { describe, it, expect, afterEach } from "vitest";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { RoomServer, EMPTY_ROOM_GRACE, HOST_GRACE, cleanName } from "../server/rooms.js";
import { attachMultiplayer } from "../server/attach.js";
import { Phase } from "../src/game/config.js";
import { FACE_DOWN } from "../src/core/tiles.js";
import { seededRandom } from "./helpers.js";

/** Timers that only run when the test says so. */
function manualTimers() {
  const jobs = new Set();
  return {
    schedule(fn, ms) {
      const job = { fn, ms };
      jobs.add(job);
      return job;
    },
    cancel: (job) => jobs.delete(job),
    /** Run every job due within `ms` (and what those schedule), once. */
    run(ms = Infinity) {
      for (const job of [...jobs]) {
        if (job.ms > ms) continue;
        jobs.delete(job);
        job.fn();
      }
    },
    get size() {
      return jobs.size;
    },
  };
}

function setup() {
  const timers = manualTimers();
  const server = new RoomServer({ schedule: timers.schedule, cancel: timers.cancel, random: seededRandom(7) });
  /** A fake connection that records what it was sent. */
  const client = () => {
    const c = {
      inbox: [],
      send: (m) => c.inbox.push(m),
      last: (type) => c.inbox.filter((m) => m.type === type).at(-1),
    };
    c.conn = server.connect(c);
    c.say = (m) => c.conn.message(m);
    return c;
  };
  return { server, timers, client };
}

describe("rooms", () => {
  it("creates a room with a short code and seats the creator as host", () => {
    const { client } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const joined = ana.last("joined");
    expect(joined.code).toMatch(/^[A-Z2-9]{4}$/);
    expect(joined.seat).toBe(0);
    expect(ana.last("lobby")).toMatchObject({ host: 0, started: false, players: [{ seat: 0, name: "Ana" }] });
  });

  it("lets friends join with the code, in any case, up to four", () => {
    const { client } = setup();
    const host = client();
    host.say({ type: "create", name: "Ana" });
    const { code } = host.last("joined");
    const others = [1, 2, 3].map((n) => {
      const c = client();
      c.say({ type: "join", code: code.toLowerCase(), name: `P${n}` });
      return c;
    });
    expect(others.map((c) => c.last("joined").seat)).toEqual([1, 2, 3]);
    expect(host.last("lobby").players).toHaveLength(4);

    const late = client();
    late.say({ type: "join", code, name: "Late" });
    expect(late.last("error").message).toMatch(/full/);
  });

  it("says so when the code is wrong", () => {
    const { client } = setup();
    const c = client();
    c.say({ type: "join", code: "ZZZZ", name: "Ana" });
    expect(c.last("error").message).toMatch(/no room/);
  });

  it("starts with cats in the empty seats, and only the host can start", () => {
    const { client } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const ben = client();
    ben.say({ type: "join", code: ana.last("joined").code, name: "Ben" });

    ben.say({ type: "start" });
    expect(ana.last("state")).toBeUndefined();

    ana.say({ type: "start" });
    expect(ana.last("lobby").started).toBe(true);
    const state = ana.last("state").state;
    expect(state.seats.map((s) => [s.name, s.bot])).toEqual([
      ["Ana", false],
      ["Ben", false],
      ["Mochi", true],
      ["Tofu", true],
    ]);
    expect(ben.last("state").state.me).toBe(1);
  });

  it("sends each player only their own hand", () => {
    const { client } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const ben = client();
    ben.say({ type: "join", code: ana.last("joined").code, name: "Ben" });
    ana.say({ type: "start" });

    const a = ana.last("state").state;
    const b = ben.last("state").state;
    expect(a.seats[0].tiles).not.toContain(FACE_DOWN);
    expect(a.seats[1].tiles.every((t) => t === FACE_DOWN)).toBe(true);
    expect(b.seats[0].tiles.every((t) => t === FACE_DOWN)).toBe(true);
    expect(b.seats[1].tiles).not.toContain(FACE_DOWN);
  });

  it("plays moves for the seat they come from", () => {
    const { client } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const ben = client();
    ben.say({ type: "join", code: ana.last("joined").code, name: "Ben" });
    ana.say({ type: "start" });

    ben.say({ type: "act", action: { type: "tap", i: 0 } }); // not Ben's turn
    expect(ben.last("state").state.hand.sel).toBe(-1);
    ana.say({ type: "act", action: { type: "tap", i: 2 } });
    ana.say({ type: "act", action: { type: "tap", i: 2 } });
    expect(ben.last("state").state.discards).toHaveLength(1);
  });

  it("lets a cat play for someone who dropped, and gives the seat back when they return", () => {
    const { client, timers } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const { code, token } = ana.last("joined");
    const ben = client();
    ben.say({ type: "join", code, name: "Ben" });
    ana.say({ type: "start" });

    ana.conn.close(); // Ana's phone loses its connection on her turn
    expect(ben.last("state").state.seats[0]).toMatchObject({ bot: true, away: true });
    expect(ben.last("lobby").host).toBe(0); // still Ana's room while she might come back
    timers.run(1000); // the cat discards for her
    expect(ben.last("state").state.discards.length).toBeGreaterThan(0);

    const back = client();
    back.say({ type: "join", code, token });
    expect(back.last("joined").seat).toBe(0);
    const s = back.last("state").state;
    expect(s.me).toBe(0);
    expect(s.seats[0].bot).toBe(false);
    expect(s.seats[0].away).toBeUndefined();
  });

  it("frees the seat of someone who leaves before the game starts", () => {
    const { client } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const ben = client();
    ben.say({ type: "join", code: ana.last("joined").code, name: "Ben" });
    ben.say({ type: "leave" });
    expect(ben.last("left")).toBeDefined();
    expect(ana.last("lobby")).toMatchObject({ host: 0, players: [{ name: "Ana" }] });
  });

  it("ends the room for everyone when the host leaves", () => {
    for (const started of [false, true]) {
      const { server, client } = setup();
      const ana = client();
      ana.say({ type: "create", name: "Ana" });
      const { code } = ana.last("joined");
      const ben = client();
      ben.say({ type: "join", code, name: "Ben" });
      if (started) ana.say({ type: "start" });
      ana.say({ type: "leave" });
      expect(ben.last("closed").message).toMatch(/host/);
      expect(server.rooms.has(code)).toBe(false);
      ben.say({ type: "act", action: { type: "discard", tile: 0 } }); // not in a room any more: ignored
    }
  });

  it("waits a little for a host who dropped, then ends the room for everyone", () => {
    const { server, client, timers } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const { code, token } = ana.last("joined");
    const ben = client();
    ben.say({ type: "join", code, name: "Ben" });
    ana.conn.close(); // a refresh, before the game starts
    expect(server.rooms.has(code)).toBe(true);
    const back = client();
    back.say({ type: "join", code, token }); // back in time
    expect(back.last("joined").seat).toBe(0);
    timers.run(HOST_GRACE);
    expect(ben.last("closed")).toBeUndefined();

    back.conn.close(); // gone for good
    timers.run(HOST_GRACE);
    expect(ben.last("closed").message).toMatch(/host/);
    expect(server.rooms.has(code)).toBe(false);
  });

  it("closes a room a while after everyone has gone", () => {
    const { server, client, timers } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const { code } = ana.last("joined");
    ana.say({ type: "start" });
    ana.conn.close();
    expect(server.rooms.has(code)).toBe(true); // time to come back after a reload
    timers.run(EMPTY_ROOM_GRACE);
    expect(server.rooms.has(code)).toBe(false);
  });

  it("keeps the room if someone comes back in time", () => {
    const { server, client, timers } = setup();
    const ana = client();
    ana.say({ type: "create", name: "Ana" });
    const { code, token } = ana.last("joined");
    ana.say({ type: "start" });
    ana.conn.close();
    client().say({ type: "join", code, token });
    timers.run(EMPTY_ROOM_GRACE);
    expect(server.rooms.has(code)).toBe(true);
  });

  it("tidies up names", () => {
    expect(cleanName("  <b>Ana</b>  ", "x")).toBe("bAna/b");
    expect(cleanName("", "Player 2")).toBe("Player 2");
    expect(cleanName("a".repeat(40), "x")).toHaveLength(12);
  });
});

describe("over real WebSockets", () => {
  let http;
  afterEach(() => new Promise((done) => (http ? http.close(done) : done())));

  /** Connect and collect messages; `next(type)` waits for the next message of that type. */
  async function connect(port) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox = [];
    const waiters = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(String(data));
      inbox.push(msg);
      for (const w of [...waiters]) {
        if (w.type === msg.type) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(msg);
        }
      }
    });
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    return {
      ws,
      inbox,
      send: (m) => ws.send(JSON.stringify(m)),
      next: (type) => new Promise((resolve) => waiters.push({ type, resolve })),
    };
  }

  it("runs a room for two browsers", async () => {
    http = createServer();
    attachMultiplayer(http, new RoomServer({ random: seededRandom(3) }));
    await new Promise((r) => http.listen(0, "127.0.0.1", r));
    const { port } = http.address();

    const ana = await connect(port);
    let joined = ana.next("joined");
    ana.send({ type: "create", name: "Ana" });
    const { code } = await joined;

    const ben = await connect(port);
    joined = ben.next("joined");
    ben.send({ type: "join", code, name: "Ben" });
    expect((await joined).seat).toBe(1);

    const benState = ben.next("state");
    ana.send({ type: "start" });
    const { state } = await benState;
    expect(state.me).toBe(1);
    expect(state.phase).toBe(Phase.DISCARD);
    expect(state.seats.map((s) => s.name)).toEqual(["Ana", "Ben", "Mochi", "Tofu"]);

    // Garbage is ignored rather than crashing the server.
    ana.ws.send("not json");
    ana.send({ type: "act", action: { type: "tap", i: 1e9 } });
    const after = ana.next("state");
    ana.send({ type: "act", action: { type: "tap", i: 0 } });
    expect((await after).state.hand.sel).toBe(0);

    ana.ws.close();
    ben.ws.close();
  });

  it("leaves other upgrade requests alone", async () => {
    http = createServer();
    attachMultiplayer(http);
    let other = 0;
    http.on("upgrade", (req, socket) => {
      if (req.url === "/elsewhere") {
        other++;
        socket.destroy();
      }
    });
    await new Promise((r) => http.listen(0, "127.0.0.1", r));
    const ws = new WebSocket(`ws://127.0.0.1:${http.address().port}/elsewhere`);
    await new Promise((r) => ws.once("error", r));
    expect(other).toBe(1);
  });
});
