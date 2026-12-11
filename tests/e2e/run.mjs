// Starts the production server, runs the browser tests, then stops the server.
// --test-timeout also limits each whole file, and the site audit (every page on three screen sizes) takes ~3 minutes.
// Prerequisites: `npm run db:start` and `npm run build`.
import { spawn } from "node:child_process";

const port = process.env.PORT ?? "3000";
// detached: the server gets its own process group, so stopping it also stops
// the next-server child that npx starts (otherwise it keeps the port busy).
const server = spawn("npx", ["next", "start", "-p", port], { stdio: ["ignore", "pipe", "inherit"], detached: true });
const stopServer = () => {
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
};
process.on("exit", stopServer);
const base = `http://localhost:${port}`;

for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 500));
}

const tests = spawn("node", ["--test", "--test-concurrency=1", "--test-timeout=300000", "tests/e2e/*.e2e.test.mjs"], {
  stdio: "inherit",
  env: { ...process.env, E2E_BASE_URL: base },
});
const code = await new Promise((r) => tests.on("exit", r));
stopServer();
process.exit(code ?? 1);
