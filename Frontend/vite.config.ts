import path from "node:path";

import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

import { listLocalMedia } from "./app/lib/media/local-files.server.ts";

export default defineConfig(({ command }) => ({
  plugins: [tailwindcss(), reactRouter()],
  resolve: {
    tsconfigPaths: true,
  },
  // The production server takes the list of pictures from its build, not from its disk
  // (app/lib/media/resolve.server.ts). Only that server-only module names it.
  define:
    command === "build"
      ? {
          __LOCAL_MEDIA_FILES__: JSON.stringify(
            listLocalMedia(path.resolve(import.meta.dirname, "public/images")),
          ),
        }
      : {},
  build: {
    // Fonts stay files, never data: URLs in the stylesheet: the content security policy allows
    // fonts from this site only, and a subset no page uses is then never downloaded.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin API access in development; production routes /api through the gateway.
    proxy: {
      "/api": { target: "http://127.0.0.1:3001", changeOrigin: false },
    },
  },
}));
