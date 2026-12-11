import { defineConfig } from "vite";
import { attachMultiplayer } from "./server/attach.js";

/** Host online rooms on Vite's own dev and preview servers, so `npm run dev` has multiplayer. */
const multiplayer = () => ({
  name: "mahjong-multiplayer",
  configureServer(server) {
    if (server.httpServer) attachMultiplayer(server.httpServer);
  },
  configurePreviewServer(server) {
    attachMultiplayer(server.httpServer);
  },
});

export default defineConfig({
  // Relative asset paths so the built site works from any subfolder (e.g. GitHub Pages).
  base: "./",
  plugins: [multiplayer()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
  },
});
