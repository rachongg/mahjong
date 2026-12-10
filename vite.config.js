import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths so the built site works from any subfolder (e.g. GitHub Pages).
  base: "./",
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
  },
});
