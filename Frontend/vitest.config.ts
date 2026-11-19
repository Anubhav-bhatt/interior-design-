import { defineConfig } from "vitest/config";

// Kept separate from vite.config.ts: the React Router plugin is a build-time
// framework plugin and is not meant to run inside Vitest.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
