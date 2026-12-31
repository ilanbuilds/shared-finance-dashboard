// Checks the public demo as visitors get it: npm run test:demo
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const SITE = "http://localhost:3202";
// Only what's listed here is passed on, so no real setting can be used by accident
const site = spawn("node_modules/.bin/next", ["start", "--hostname", "127.0.0.1", "--port", "3202"], {
  env: { PATH: process.env.PATH, NODE_ENV: "production", PUBLIC_DEMO: "1" }, stdio: ["ignore", "ignore", "inherit"],
});
let checks = 0;
const check = (ok: boolean, message: string) => { assert.ok(ok, message); checks++; };
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(SITE).then((r) => r.ok, () => false)) break;
    await sleep(200);
  }
  for (const path of ["/", "/spending", "/budgets", "/bills", "/savings", "/transactions", "/accounts", "/status", "/?view=Sam"]) {
    const page = await fetch(SITE + path, { redirect: "manual" });
    check(page.status === 200, `${path} should open without signing in`);
    check((await page.text()).includes("Made-up data"), `${path} should say the data is made up`);
  }
  // Pages are shared between visitors, so one person's choices must not change them
  for (const path of ["/", "/budgets?view=Sam"]) {
    const [plain, dark] = await Promise.all(["", "theme=dark"].map((cookie) => fetch(SITE + path, { headers: { cookie } })));
    check(plain!.headers.get("vercel-cdn-cache-control")?.includes("max-age") === true, `${path} should allow saved copies`);
    check(!plain!.headers.get("content-security-policy")?.includes("nonce"), `${path} shouldn't carry a one-time value`);
    check((await plain!.text()) === (await dark!.text()), `${path} should be the same for everyone`);
  }
  const auth = await fetch(`${SITE}/api/auth/ok`);
  check(auth.status === 404, "sign-in shouldn't exist in the demo");
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
  for (const [id, { exportedName }] of Object.entries(manifest.node as Record<string, { exportedName: string }>)) {
    if (!/^(save|remove|set)/.test(exportedName)) continue;
    const body = new FormData();
    body.append("0", '[null,"$K1"]');
    body.append("_1_id", "t1");
    const reply = await fetch(`${SITE}/accounts`, { method: "POST", headers: { origin: SITE, "next-action": id }, body });
    check((await reply.text()).includes("This is a demo"), `${exportedName} should be refused`);
  }
  check(checks >= 34, "some saves weren't found");
  console.log(`The demo works: ${checks} checks passed`);
} finally {
  site.kill();
}
