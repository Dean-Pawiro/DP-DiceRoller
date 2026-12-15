import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { presetApi } from "./preset-api.js";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const address = { host: "127.0.0.1", port: 5173, strictPort: true };

export default defineConfig({
  server: { ...address, watch: { ignored: ["**/presets.json*"] } },
  preview: address,
  // Keep sounds as files: script.js groups them by file name.
  build: { assetsInlineLimit: 0 },
  plugins: [
    presetApi(new URL("./presets.json", import.meta.url)),
    {
      name: "app-version",
      transformIndexHtml: (html) => html.replaceAll("%APP_VERSION%", version),
    },
    {
      // tray.py holds our stdin open. Reading it lets Vite notice when the tray
      // app is gone, and exit instead of staying behind.
      name: "exit-with-tray",
      configureServer() {
        if (process.env.DICE_ROLLER_TRAY) {
          process.stdin.resume();
        }
      },
    },
  ],
});
