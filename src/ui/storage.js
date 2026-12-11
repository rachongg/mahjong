/** Web storage that never throws (private mode, disabled storage, sandboxed iframes). */
const store = (area) => ({
  get(key) {
    try {
      return area().getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      area().setItem(key, value);
    } catch {
      /* ignore */
    }
  },
  remove(key) {
    try {
      area().removeItem(key);
    } catch {
      /* ignore */
    }
  },
});

/** Kept across visits. */
export const storage = store(() => localStorage);
/** Kept for this tab only, across reloads. */
export const tabStorage = store(() => sessionStorage);
