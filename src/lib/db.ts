import { Pool } from "pg";

// Created on first use, so building the site doesn't need a database.
// Kept on globalThis so reloads during development reuse one pool.
const saved = globalThis as unknown as { financePool?: Pool };

export function pool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing.");
  return (saved.financePool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
  }));
}
