/**
 * Serves the built site for a client demonstration, on its own port and
 * against the demonstration API only:
 *
 *   npm run demo:site --workspace Frontend     http://localhost:5300
 *
 * It is the production build (its security headers, caching and speed), with
 * plain http allowed because the address is this machine. The demonstration
 * API (`npm run demo:api --workspace Backend`) uses the isolated database
 * `carpet_commerce_demo`. Nothing here reads or writes the development setup.
 */
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const FRONTEND = path.resolve(import.meta.dirname, "..");
const SITE = "http://localhost:5300";
const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: new URL(SITE).port,
  HOST: "localhost",
  SITE_URL: SITE,
  CATALOG_API_URL: "http://127.0.0.1:3101",
  MEDIA_PROVIDER: "local",
};
const run = { cwd: FRONTEND, env, stdio: "inherit" } as const;

if (!process.argv.includes("--no-build")) {
  const build = spawnSync("npx", ["react-router", "build"], run);
  if (build.status !== 0) process.exit(build.status ?? 1);
}
console.log(`Demonstration site: ${SITE}`);
const server = spawn("npx", ["react-router-serve", "./build/server/index.js"], run);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
