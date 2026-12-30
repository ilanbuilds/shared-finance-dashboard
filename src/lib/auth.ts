import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { isAllowed } from "./allowed.ts";
import { pool } from "./db.ts";

const ONE_DAY = 60 * 60 * 24;

export function authOptions() {
  return {
    database: pool(),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        prompt: "select_account",
      },
    },
    // Sign in again after 24 hours, however active you've been
    session: { expiresIn: ONE_DAY, disableSessionRefresh: true },
    account: { encryptOAuthTokens: true },
    rateLimit: { enabled: true, storage: "database" },
    databaseHooks: {
      user: {
        create: {
          // Anyone not on the list is turned away before anything is saved
          before: async (user) => {
            if (!isAllowed(user.email, user.emailVerified)) {
              // The code sends them back to our sign-in page with a message
              throw new APIError("FORBIDDEN", { code: "NOT_ALLOWED", message: "This account isn't allowed." });
            }
          },
        },
      },
    },
    onAPIError: { errorURL: "/sign-in" },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  } satisfies BetterAuthOptions;
}

function create() {
  return betterAuth(authOptions());
}

let instance: ReturnType<typeof create> | undefined;

/** Created on first use, so building the site doesn't need secrets. */
export function auth() {
  return (instance ??= create());
}
