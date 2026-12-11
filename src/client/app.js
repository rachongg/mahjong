/**
 * What the UI talks to. It shows one table at a time, local or online; both offer the same
 * thing: `state` (the table as seen from your seat, see Game#view) and `act(action)`.
 *
 * Events: "change", "handstart", "result" (as on Game).
 */
export function createApp() {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  /** @type {null | { online: boolean, state: object | null, act(a: object): void, stop(): void }} */
  let table = null;

  const app = {
    /** @returns {any} the current table's state, or null before the first one arrives */
    get state() {
      return table?.state ?? null;
    },
    get online() {
      return Boolean(table?.online);
    },
    /** @param {import("../game/actions.js").Action} action */
    act(action) {
      table?.act(action);
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
    },
    emit(event) {
      for (const fn of listeners.get(event) ?? []) fn();
    },
    /** Switch to another table; the old one stops. */
    use(next) {
      table?.stop();
      table = next;
      app.emit("handstart");
      if (next.state) app.emit("change");
    },
  };
  return app;
}
