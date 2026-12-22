import { defineConfig } from "vite";

// A multi-page app: three HTML entry points (landing, host TV, player phone).
export default defineConfig({
  appType: "mpa",
  build: {
    rollupOptions: {
      input: {
        index: "index.html",
        host: "host.html",
        play: "play.html",
      },
    },
  },
});
