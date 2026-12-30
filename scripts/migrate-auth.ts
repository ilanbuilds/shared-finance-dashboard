// Creates the sign-in tables. Safe to run repeatedly:
// node --env-file=.env scripts/migrate-auth.ts
import { getMigrations } from "better-auth/db/migration";
import { authOptions } from "../src/lib/auth.ts";
import { pool } from "../src/lib/db.ts";

const { runMigrations, toBeCreated } = await getMigrations(authOptions());
await runMigrations();
console.log(toBeCreated.length ? `Created ${toBeCreated.map((t) => t.table).join(", ")}` : "Already up to date");
await pool().end();
