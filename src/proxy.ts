import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const policyWith = (scripts: string) => [
  "default-src 'self'",
  `script-src 'self' ${scripts}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'none'",
].join("; ");

/**
 * Runs before every page. It limits which scripts the browser may run, and
 * sends visitors with no sign-in cookie to the sign-in page.
 * The real check is requireUser() in lib/session.ts.
 */
export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  // The same rule as isDemo() in lib/session.ts
  const isDemo = process.env.PUBLIC_DEMO === "1" && !process.env.DATABASE_URL;
  // Demo pages are shared between visitors, so they can't carry a one-time value
  if (isDemo) {
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", policyWith(`'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`));
    return response;
  }
  const isSignIn = request.nextUrl.pathname === "/sign-in";
  if (!isSignIn && !getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }

  // A new random value each time. Only scripts carrying it are allowed to run.
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = policyWith(`'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|icon.svg).*)"],
};
