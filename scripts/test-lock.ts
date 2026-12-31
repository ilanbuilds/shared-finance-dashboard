// Tries to break into a production copy of the site: npm run test:lock
// Uses only the made-up data in finance_demo.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const SITE = "http://localhost:3200";
const key = (fill: number) => Buffer.alloc(32, fill).toString("base64");
Object.assign(process.env, {
  PUBLIC_DEMO: "1", // must have no effect once a database is connected
  DATABASE_URL: "postgresql:///finance_demo",
  DATA_KEY: key(1),
  INDEX_KEY: key(2),
  PERSONAL_NAMES: "Nobody",
  ALLOWED_EMAILS: "first@example.com,second@example.com",
  BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
  BETTER_AUTH_URL: SITE,
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "test",
});
const [firstEmail = "", secondEmail = ""] = (process.env.ALLOWED_EMAILS ?? "").split(",");
assert.ok(firstEmail && secondEmail, "ALLOWED_EMAILS needs two addresses");
process.env.BETTER_AUTH_URL = SITE;
const seed = () =>
  assert.equal(spawnSync(".venv/bin/python", ["tools/demo_data.py"], { stdio: "inherit" }).status, 0);

seed();
const { getMigrations } = await import("better-auth/db/migration");
const { auth, authOptions } = await import("../src/lib/auth.ts");
const { pool } = await import("../src/lib/db.ts");
const addSignInTables = async () => (await getMigrations(authOptions())).runMigrations();
await addSignInTables();

async function cookieFor(email: string, verified = true, expires = "1 day") {
  const id = randomBytes(8).toString("hex");
  const token = randomBytes(24).toString("hex");
  await pool().query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, 'Test', $2, $3, now(), now())`,
    [id, email, verified],
  );
  await pool().query(
    `INSERT INTO session (id, token, "userId", "expiresAt", "createdAt", "updatedAt")
     VALUES ($1, $1, $2, now() + $3::interval, now(), now())`,
    [token, id, expires],
  );
  const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

const allowed = await cookieFor(firstEmail);
const intruders: Record<string, string> = {
  "signed out": "",
  "invented cookie": `better-auth.session_token=made.up`,
  "third Google account": await cookieFor("third@example.com"),
  "unverified email": await cookieFor(secondEmail, false),
  "expired session": await cookieFor(secondEmail.toUpperCase(), true, "-1 minute"),
};

const site = spawn("node_modules/.bin/next", ["start", "--hostname", "127.0.0.1", "--port", "3200"], {
  env: { ...process.env, NODE_ENV: "production" }, stdio: ["ignore", "ignore", "inherit"],
});
const get = (path: string, cookie: string, headers = {}) =>
  fetch(SITE + path, { headers: { cookie, ...headers }, redirect: "manual" });

// Changes made by each kind of save. Used to prove refused saves did nothing.
const snapshot = async () =>
  JSON.stringify((await pool().query(`
    SELECT (SELECT json_agg(m ORDER BY item_id) FROM manual_items m) AS items,
           (SELECT json_agg(v ORDER BY item_id, as_of) FROM manual_values v) AS amounts,
           (SELECT json_agg(f ORDER BY merchant_key) FROM merchant_fixes f) AS fixes,
           (SELECT json_agg(a ORDER BY account_id) FROM accounts a) AS accounts,
           (SELECT json_agg(b ORDER BY budget_id) FROM budgets b) AS budgets,
           (SELECT json_agg(b ORDER BY bill_id) FROM manual_bills b) AS bills,
           (SELECT count(*) FROM transactions WHERE not_a_bill) AS hidden,
           (SELECT count(*) FROM transactions WHERE category_override IS NOT NULL) AS overrides`)).rows);

/** The ID of each save. */
function findActions(): Record<string, string> {
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
  return Object.fromEntries(
    Object.entries(manifest.node as Record<string, { exportedName: string }>).map(([id, a]) => [a.exportedName, id]),
  );
}

let checks = 0;
const check = (ok: boolean, message: string) => {
  assert.ok(ok, message);
  checks++;
};

try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(SITE + "/sign-in").then((r) => r.ok, () => false)) break;
    await sleep(200);
  }

  // Pages
  const pages = ["/", "/spending", "/budgets", "/bills", "/savings", "/transactions", "/accounts", "/status", "/?view=Sam", "/nothing-here"];
  // People, banks, accounts, merchants and dollar amounts. A bare "$2" isn't
  // money: it's how Next.js numbers the pieces of a page.
  const private_ = new RegExp(
    [
      "Alex", "Harbor", "Northstar", "Valley", "Meridian", "Everyday Checking", "Rainy Day", "Travel Card", "Family car", "Car loan",
      "Piano", "Dog walker", "NETFLIX", "GREENLEAF", "PANTRY", "PAYROLL", "OAKRIDGE", "\\$\\d{1,3},\\d{3}", "\\$\\d+\\.\\d\\d",
    ].join("|"),
  );
  check(private_.test(await (await get("/", allowed)).text()), "an allowed person should see data");
  for (const path of pages) {
    const { headers } = await get(path, allowed);
    check(!headers.has("vercel-cdn-cache-control") && /no-store/.test(headers.get("cache-control") ?? ""), `${path} must never be kept as a shared copy`);
  }
  for (const [who, cookie] of Object.entries(intruders)) {
    for (const path of pages) {
      // The second request is the background kind Next.js uses between pages
      for (const headers of [{}, { rsc: "1" }, { rsc: "1", "next-router-prefetch": "1", purpose: "prefetch" }]) {
        const body = await (await get(path, cookie, headers)).text();
        check(!private_.test(body), `${who} saw data on ${path}`);
      }
    }
  }

  // Saves
  const { rows: [transaction] } = await pool().query("SELECT transaction_id FROM transactions ORDER BY 1 LIMIT 1");
  const { rows: [account] } = await pool().query("SELECT account_id FROM accounts ORDER BY 1 LIMIT 1");
  const forms: Record<string, Record<string, string>> = {
    saveCategory: { id: transaction.transaction_id, category: "Travel", scope: "merchant" },
    saveItem: { name: "Boat", type: "vehicle", value: "5000", owner: "" },
    setArchived: { id: "demo-0", archive: "yes" },
    saveAccount: { id: account.account_id, kind: "loan", active: "" },
    saveBudget: { category: "Travel", amount: "250", owner: "" },
    removeBudget: { id: '[null,"Groceries"]' },
    saveBill: { name: "Storage", amount: "80", day: "3", owner: "" },
    removeBill: { id: "demo-bill" },
    setNotBill: { id: transaction.transaction_id, hide: "yes" },
  };
  const actions = findActions();
  const save = (name: string, cookie: string, origin = SITE) => {
    const id = actions[name];
    assert.ok(id, `${name} is missing from the build`);
    const body = new FormData();
    for (const [field, value] of Object.entries(forms[name]!)) body.append(`_1_${field}`, value);
    body.append("0", '[null,"$K1"]');
    return fetch(SITE + "/accounts", {
      method: "POST", headers: { cookie, origin, "next-action": id }, body, redirect: "manual",
    });
  };
  const before = await snapshot();
  for (const name of Object.keys(forms)) {
    for (const [who, cookie] of Object.entries(intruders)) {
      const body = await (await save(name, cookie)).text();
      check(!private_.test(body), `${who} got data back from ${name}`);
      check((await snapshot()) === before, `${who} changed something with ${name}`);
    }
    await save(name, allowed, "https://evil.example");
    check((await snapshot()) === before, `another website used ${name}`);
  }
  // The same requests must work for an allowed person, or this proves nothing
  for (const name of Object.keys(forms)) {
    const last = await snapshot();
    await save(name, allowed);
    check((await snapshot()) !== last, `${name} didn't work for an allowed person`);
  }

  // Accounts can only come from Google, and only for the two approved emails
  const signUp = await fetch(SITE + "/api/auth/sign-up/email", {
    method: "POST", headers: { "content-type": "application/json", origin: SITE },
    body: JSON.stringify({ email: "first@example.com", password: "a-long-password", name: "x" }),
  });
  check(!signUp.ok, "password sign-up should be off");
  const { internalAdapter } = await auth().$context;
  await assert.rejects(
    async () => internalAdapter.createUser({ email: "new@example.com", name: "x", emailVerified: true }, { method: "oauth" } as never),
    /allowed/,
  );
  checks++;
  console.log(`The lock held: ${checks} checks passed`);
} finally {
  site.kill();
  await pool().end();
}
