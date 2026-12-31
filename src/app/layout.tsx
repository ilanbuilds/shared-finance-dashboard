import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/figtree";
import "./globals.css";
import { isDemo } from "@/lib/session";

const PREVIEW = {
  title: "Shared finance dashboard: live demo",
  description: "Net worth, spending, budgets and bills for two people in one place. Explore it with an invented couple's accounts.",
};
export function generateMetadata(): Metadata {
  const title = { default: "Our finances", template: "%s | Our finances" };
  if (!isDemo()) return { title };
  // How the demo's link looks when it's shared
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return {
    title,
    description: PREVIEW.description,
    metadataBase: new URL(host ? `https://${host}` : "http://localhost:3400"),
    openGraph: { ...PREVIEW, type: "website", images: [{ url: "/preview.png", width: 1200, height: 630, alt: "The dashboard's overview with made-up accounts" }] },
    twitter: { card: "summary_large_image" },
  };
}
export const viewport: Viewport = {
  viewportFit: "cover", // use the whole iPhone screen, so globals.css can fit around its edges
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0a7a5a" },
    { media: "(prefers-color-scheme: dark)", color: "#0b4f3c" },
  ],
};
// Every page is built per request: nothing private is ever stored as a file
export const dynamic = "force-dynamic";

// The demo's pages are shared between visitors, so each device applies its own
// choice of light or dark before anything is drawn
const APPLY_THEME = `const t=/(?:^|; )theme=(dark|light)(?:;|$)/.exec(document.cookie);if(t)document.documentElement.dataset.theme=t[1]`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  if (isDemo()) {
    return (
      <html lang="en" suppressHydrationWarning>
        <body>
          <script dangerouslySetInnerHTML={{ __html: APPLY_THEME }} />
          {children}
        </body>
      </html>
    );
  }
  // Without a choice, the look follows the device
  const chosen = (await cookies()).get("theme")?.value;
  const theme = chosen === "dark" || chosen === "light" ? chosen : undefined;
  return (
    <html lang="en" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
