/** A WebSocket to the game server, speaking JSON messages (see server/rooms.js). */

/** The server is the page's own host unless VITE_SERVER_URL says otherwise (e.g. static hosting). */
export function serverUrl() {
  const configured = import.meta.env?.VITE_SERVER_URL;
  if (configured) return configured;
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}

export class Connection {
  /**
   * @param {object} handlers
   * @param {(msg: any) => void} handlers.onMessage
   * @param {() => void} handlers.onClose called when an open connection drops (not on close())
   */
  constructor({ onMessage, onClose }) {
    this.onMessage = onMessage;
    this.onClose = onClose;
    /** @type {WebSocket | null} */ this.ws = null;
  }

  get isOpen() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** @returns {Promise<void>} */
  open() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(serverUrl());
      this.ws = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        resolve();
      };
      ws.onerror = () => {
        if (!opened) reject(new Error("Couldn't reach the game server."));
      };
      ws.onclose = () => {
        if (this.ws !== ws) return; // closed on purpose
        this.ws = null;
        if (opened) this.onClose();
        else reject(new Error("Couldn't reach the game server."));
      };
      ws.onmessage = (e) => {
        let msg;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        this.onMessage(msg);
      };
    });
  }

  send(msg) {
    if (this.isOpen) this.ws.send(JSON.stringify(msg));
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
