/**
 * Light/dark toggle. The saved theme is applied before first paint by an inline script in
 * index.html (to avoid a flash); this module only handles switching.
 */
import { storage } from "./storage.js";

export const THEME_KEY = "mahjong-theme";

export function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  storage.set(THEME_KEY, root.dataset.theme);
}
