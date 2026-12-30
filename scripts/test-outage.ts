// Checks that the site explains database failures: npm run test:outage
// A pretend database on this Mac refuses every connection in a chosen way.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

const SITE = "http://localhost:3201";
let failure = { code: "", message: "" };
const database = createServer((socket) => {
  socket.on("error", () => {});
  socket.once("data", () => {
    const fields = Buffer.from(`SFATAL\0VFATAL\0C${failure.code}\0M${failure.message}\0\0`);
    const length = Buffer.alloc(4);
    length.writeInt32BE(fields.length + 4);
    socket.end(Buffer.concat([Buffer.from("E"), length, fields]));
  });
});
await new Promise<void>((ready) => database.listen(5999, "127.0.0.1", ready));

const site = spawn("node_modules/.bin/next", ["start", "--hostname", "127.0.0.1", "--port", "3201"], {
  env: {
    ...process.env, NODE_ENV: "production", DATABASE_URL: "postgresql://test@127.0.0.1:5999/test",
    DATA_KEY: "", INDEX_KEY: "", ALLOWED_EMAILS: "a@example.com", BETTER_AUTH_URL: SITE,
    BETTER_AUTH_SECRET: Buffer.alloc(32, 5).toString("base64"),
    GOOGLE_CLIENT_ID: "test", GOOGLE_CLIENT_SECRET: "test",
  },
  stdio: "ignore",
});

try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(SITE + "/sign-in").then((r) => r.ok, () => false)) break;
    await sleep(200);
  }
  const { createHmac } = await import("node:crypto");
  const signature = createHmac("sha256", Buffer.alloc(32, 5).toString("base64")).update("token").digest("base64");
  const cookie = `better-auth.session_token=${encodeURIComponent(`token.${signature}`)}`;
  const cases = [
    ["53000", "compute time quota used", "database.quota"],
    ["XX000", "project size limit (1024 MB) has been exceeded", "database.storage"],
    ["28P01", "password authentication failed", "database.password"],
    ["53300", "remaining connection slots are reserved", "database.connections"],
  ] as const;
  for (const [code, message, expected] of cases) {
    failure = { code, message };
    const page = await (await fetch(SITE + "/", { headers: { cookie } })).text();
    assert.ok(page.includes(expected), `${code} should be explained as ${expected}`);
    assert.ok(!page.includes(message), "the database's own message should stay hidden");
  }
  if (process.argv.includes("--hold")) {
    failure = { code: "53000", message: "quota" };
    console.log(cookie);
    await sleep(60_000);
  }
  console.log(`${cases.length} outages explained correctly`);
} finally {
  site.kill();
  database.close();
}
