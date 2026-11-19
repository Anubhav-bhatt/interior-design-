import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          // Needs nothing but Node: `npm run test:unit`.
          name: "unit",
          environment: "node",
          include: ["tests/*.test.ts"],
        },
      },
      {
        test: {
          // Needs PostgreSQL. Works only in disposable databases it creates and drops itself.
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
