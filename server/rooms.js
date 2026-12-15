/**
 * Rooms for online play, independent of the transport. Each connection is a "client" with a
 * `send(message)` method; the server feeds its messages in and tells us when it closes.
 *
 * The server is the only one holding the real Game, so nobody can see another player's hand by
 * looking at their browser: each player is sent only `game.view(theirSeat)`.
 *
 * Client → server:
 *   { type: "create", name }                  open a room and sit at seat 0 (the host)
 *   { type: "join", code, name, token? }      join a room, or take your seat back with your token
 *   { type: "start" }                         host only: deal, cats fill the empty seats
 *   { type: "act", action }                   a move, see src/game/actions.js
 *   { type: "leave" }
 * Server → client:
 *   { type: "joined", code, seat, token }
 *   { type: "lobby", code, host, started, players: [{ seat, name, connected }] }
 *   { type: "state", state }                  your view of the table
 *   { type: "event", name }                   "handstart" | "result"
 *   { type: "left" } | { type: "error", message }
 *   { type: "closed", message }               the host left, so the room ended for everyone
 *
 * The host's room: when the host leaves, it ends for everyone. If the host only drops (a
 * refresh, a phone going to sleep), the room waits HOST_GRACE for them to come back first.
 */
import { randomBytes } from "node:crypto";
import { Game } from "../src/game/Game.js";
import { dispatch } from "../src/game/actions.js";
import { PLAYER_NAMES, SEATS, HUMAN } from "../src/game/config.js";
import { secureRandom } from "../src/core/random.js";

/** No 0/O or 1/I/L, so codes are easy to read out loud. */
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 4;
const MAX_NAME = 12;
const MAX_ROOMS = 1000;
/** How long a room with nobody connected is kept, so a refresh or a dropped phone can come back. */
export const EMPTY_ROOM_GRACE = 2 * 60 * 1000;
/** How long the room waits for a host whose connection dropped before ending it for everyone. */
export const HOST_GRACE = 30 * 1000;
const CAT_NAMES = PLAYER_NAMES.filter((_, i) => i !== HUMAN);

export const cleanName = (name, fallback) =>
  String(name ?? "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME) || fallback;

/**
 * @typedef {{ send(message: object): void }} Client
 * @typedef {{ seat: number, name: string, token: string, client: Client | null }} Player
 */

class Room {
  constructor(code) {
    this.code = code;
    /** @type {Player[]} */ this.players = [];
    /** @type {Game | null} */ this.game = null;
    this.host = 0;
    this.closeTimer = null;
    this.hostTimer = null;
  }
  player(client) {
    return this.players.find((p) => p.client === client);
  }
  connected() {
    return this.players.filter((p) => p.client);
  }
  freeSeat() {
    for (let s = 0; s < SEATS; s++) if (!this.players.some((p) => p.seat === s)) return s;
    return -1;
  }
}

export class RoomServer {
  /**
   * @param {object} [deps]
   * @param {(fn: () => void, ms: number) => unknown} [deps.schedule]
   * @param {(t: unknown) => void} [deps.cancel]
   * @param {() => number} [deps.random] for room codes and shuffles
   */
  constructor({
    schedule = (fn, ms) => setTimeout(fn, ms),
    cancel = (t) => clearTimeout(t),
    random = secureRandom,
  } = {}) {
    this.schedule = schedule;
    this.cancel = cancel;
    this.random = random;
    /** @type {Map<string, Room>} */ this.rooms = new Map();
    /** @type {Map<Client, Room>} */ this.roomOf = new Map();
  }

  /** Wire up a new connection. Returns what the transport should call on message and close. */
  connect(client) {
    return {
      message: (msg) => this.handle(client, msg),
      close: () => this.disconnect(client),
    };
  }

  handle(client, msg) {
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "create":
        return this.create(client, msg.name);
      case "join":
        return this.join(client, msg.code, msg.name, msg.token);
      case "start":
        return this.start(client);
      case "act": {
        const room = this.roomOf.get(client);
        const p = room?.player(client);
        if (room?.game && p) dispatch(room.game, p.seat, msg.action);
        return;
      }
      case "leave":
        return this.leave(client);
    }
  }

  newCode() {
    for (;;) {
      let code = "";
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(this.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  create(client, name) {
    this.leave(client, { quiet: true });
    if (this.rooms.size >= MAX_ROOMS) return client.send({ type: "error", message: "The server is full right now." });
    const room = new Room(this.newCode());
    this.rooms.set(room.code, room);
    this.seat(room, client, cleanName(name, "Player 1"), 0);
  }

  join(client, code, name, token) {
    const room = this.rooms.get(
      String(code ?? "")
        .toUpperCase()
        .trim(),
    );
    if (!room) return client.send({ type: "error", message: "There's no room with that code." });

    // Coming back (a refresh, a dropped connection): take your seat back.
    const back = token && room.players.find((p) => p.token === token);
    if (back) {
      if (this.roomOf.get(client) !== room) this.leave(client, { quiet: true });
      if (back.client && back.client !== client) {
        back.client.send({ type: "error", message: "You joined this room from another tab." });
        this.roomOf.delete(back.client);
      }
      back.client = client;
      this.roomOf.set(client, room);
      this.cancel(room.closeTimer);
      room.closeTimer = null;
      if (back.seat === room.host) {
        this.cancel(room.hostTimer);
        room.hostTimer = null;
      }
      client.send({ type: "joined", code: room.code, seat: back.seat, token: back.token });
      this.sendLobby(room);
      if (room.game) {
        room.game.setBot(back.seat, false); // sends everyone the new state, if it changed
        this.sendState(room, back);
      }
      return;
    }

    if (this.roomOf.get(client) === room) return;
    if (room.game) return client.send({ type: "error", message: "That game has already started." });
    const seat = room.freeSeat();
    if (seat < 0) return client.send({ type: "error", message: "That room is full." });
    this.leave(client, { quiet: true });
    this.seat(room, client, cleanName(name, `Player ${seat + 1}`), seat);
  }

  seat(room, client, name, seat) {
    const player = { seat, name, token: randomBytes(16).toString("hex"), client };
    room.players.push(player);
    room.players.sort((a, b) => a.seat - b.seat);
    if (room.players.length === 1) room.host = seat;
    this.roomOf.set(client, room);
    client.send({ type: "joined", code: room.code, seat, token: player.token });
    this.sendLobby(room);
  }

  start(client) {
    const room = this.roomOf.get(client);
    const p = room?.player(client);
    if (!room || !p || room.game || p.seat !== room.host) return;

    const cats = CAT_NAMES.slice();
    const specs = [];
    for (let s = 0; s < SEATS; s++) {
      const person = room.players.find((q) => q.seat === s);
      specs.push(person ? { name: person.name, bot: !person.client } : { name: cats.shift(), bot: true });
    }
    const game = new Game({ schedule: this.schedule, random: this.random });
    room.game = game;
    game.on("change", () => this.broadcastState(room));
    game.on("handstart", () => this.broadcast(room, { type: "event", name: "handstart" }));
    game.on("result", () => this.broadcast(room, { type: "event", name: "result" }));
    this.sendLobby(room);
    game.newGame(specs);
  }

  /** Leave on purpose: your seat goes to a cat for the rest of the game. The host's leaving ends it. */
  leave(client, { quiet = false } = {}) {
    const room = this.roomOf.get(client);
    if (!room) return;
    const p = room.player(client);
    this.roomOf.delete(client);
    if (!quiet) client.send({ type: "left" });
    if (!p) return;
    if (p.seat === room.host) {
      return this.end(room, room.game ? "The host ended the game." : "The host closed the room.");
    }
    room.players = room.players.filter((q) => q !== p);
    room.game?.setBot(p.seat, true);
    this.afterDeparture(room);
  }

  /** The connection dropped: keep the seat (a cat plays it meanwhile) so they can come back. */
  disconnect(client) {
    const room = this.roomOf.get(client);
    if (!room) return;
    this.roomOf.delete(client);
    const p = room.player(client);
    if (!p) return;
    if (p.seat === room.host) {
      // Keep the room a little while for the host to come back (a refresh), then end it.
      p.client = null;
      room.game?.setBot(p.seat, true);
      this.cancel(room.hostTimer);
      room.hostTimer = this.schedule(() => {
        room.hostTimer = null;
        if (!p.client && this.rooms.get(room.code) === room) this.end(room, "The host left, so the game has ended.");
      }, HOST_GRACE);
    } else if (!room.game) {
      // Nothing to come back to yet; free the seat.
      room.players = room.players.filter((q) => q !== p);
    } else {
      p.client = null;
      room.game.setBot(p.seat, true);
    }
    this.afterDeparture(room);
  }

  afterDeparture(room) {
    const left = room.connected();
    this.sendLobby(room);
    if (!left.length && !room.closeTimer) {
      room.closeTimer = this.schedule(() => {
        if (!room.connected().length) this.close(room);
      }, EMPTY_ROOM_GRACE);
    }
  }

  close(room) {
    this.cancel(room.closeTimer);
    this.cancel(room.hostTimer);
    room.closeTimer = room.hostTimer = null;
    room.game?.stop();
    this.rooms.delete(room.code);
  }

  /** End the room for everyone still in it: they go back to playing on their own. */
  end(room, message) {
    for (const p of room.connected()) {
      this.roomOf.delete(p.client);
      p.client.send({ type: "closed", message });
    }
    room.players = [];
    this.close(room);
  }

  /* ---------- sending ---------- */

  broadcast(room, msg) {
    for (const p of room.connected()) p.client.send(msg);
  }

  sendLobby(room) {
    this.broadcast(room, {
      type: "lobby",
      code: room.code,
      host: room.host,
      started: Boolean(room.game),
      players: room.players.map((p) => ({ seat: p.seat, name: p.name, connected: Boolean(p.client) })),
    });
  }

  sendState(room, p) {
    const state = room.game.view(p.seat);
    // Mark people who are away (a cat is playing for them until they're back).
    for (const q of room.players) if (!q.client) state.seats[q.seat].away = true;
    p.client.send({ type: "state", state });
  }

  broadcastState(room) {
    for (const p of room.connected()) this.sendState(room, p);
  }
}
