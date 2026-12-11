/**
 * Serve online play over WebSockets at /ws on an existing HTTP server: the production server
 * (server/index.js) or Vite's dev and preview servers (see vite.config.js).
 */
import { WebSocketServer } from "ws";
import { RoomServer } from "./rooms.js";

export const WS_PATH = "/ws";
const MAX_MESSAGE = 4 * 1024;
const HEARTBEAT = 30 * 1000;

/** @param {import("node:http").Server} httpServer */
export function attachMultiplayer(httpServer, rooms = new RoomServer()) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });

  httpServer.on("upgrade", (req, socket, head) => {
    // Other upgrades (like Vite's hot reload) are someone else's.
    if (new URL(req.url, "http://x").pathname !== WS_PATH) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });

  wss.on("connection", (ws) => {
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    const conn = rooms.connect({
      send: (msg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
    });
    ws.on("message", (data) => {
      let msg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      try {
        conn.message(msg);
      } catch (err) {
        console.error("Error handling message", msg?.type, err);
      }
    });
    ws.on("close", () => conn.close());
  });

  // Drop connections that stopped answering (a phone that went to sleep), so a cat takes over.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, HEARTBEAT);
  beat.unref?.();
  httpServer.on("close", () => {
    clearInterval(beat);
    wss.close();
  });

  return { wss, rooms };
}
