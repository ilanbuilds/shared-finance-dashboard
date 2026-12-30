import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { isAllowed } from "./allowed.ts";
import { auth } from "./auth.ts";
import { explained } from "./problems.ts";

/**
 * True only for the public demo, which shows an invented couple.
 *
 * Connecting a database always turns this off, so the setting can never open a
 * site that holds real accounts. In demo mode there is no database to read.
 */
export function isDemo(): boolean {
  return process.env.PUBLIC_DEMO === "1" && !process.env.DATABASE_URL;
}

/**
 * The lock. Every page and every save calls this before touching any data.
 * The email list is checked each time, so removing someone works immediately.
 */
export const requireUser = cache(async (): Promise<{ name: string }> => {
  if (isDemo()) return { name: "Demo" };
  const requestHeaders = await headers();
  const session = await explained(() => auth().api.getSession({ headers: requestHeaders }));
  if (!session || !isAllowed(session.user.email, session.user.emailVerified)) redirect("/sign-in");
  return { name: session.user.name };
});
