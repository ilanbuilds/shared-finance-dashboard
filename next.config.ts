import type { NextConfig } from "next";

// The same rule as isDemo() in src/lib/session.ts
const isDemo = process.env.PUBLIC_DEMO === "1" && !process.env.DATABASE_URL;

const config: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          ...(isDemo ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]), // keep out of search engines
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // Everyone sees the same made-up pages, so the host can keep a copy for an
      // hour instead of building each page again. Never done for real accounts.
      ...(isDemo ? [{
        source: "/((?!api|_next).*)",
        headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }],
      }] : []),
    ];
  },
};

export default config;
