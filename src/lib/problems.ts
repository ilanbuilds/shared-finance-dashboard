import { unstable_rethrow } from "next/navigation";
import { pool } from "./db.ts";

/** Keep in step with database_problem() in tools/problems.py. */
export function databaseProblem(error: unknown): string {
  const { code = "", message = "" } = (error ?? {}) as { code?: string; message?: string };
  const text = message.toLowerCase();
  if (code === "53100" || text.includes("size limit")) return "database.storage";
  if (code === "53300" || text.includes("too many") || text.includes("connection slots")) return "database.connections";
  if (code === "53000" || /quota|exceeded/.test(text)) return "database.quota";
  if (["28P01", "28000"].includes(code) || text.includes("password authentication")) return "database.password";
  if (/^(08|57)/.test(code) || /^E[A-Z]+$/.test(code) || /timeout|terminated|connect/.test(text)) return "database.unreachable";
  return "database.other";
}

/**
 * Run something that needs the database. If it fails, find out why.
 *
 * Next.js hides error messages from visitors but does pass on `digest`, so the
 * code travels there and the error page looks up the explanation.
 */
export async function explained<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error); // redirects aren't failures
    // The sign-in library hides the original error, so ask the database directly
    const cause = await pool().query("SELECT 1").then(() => error, (reason: unknown) => reason);
    const code = databaseProblem(cause);
    console.error(`Service problem: ${code}`);
    throw Object.assign(new Error(code), { digest: code });
  }
}
