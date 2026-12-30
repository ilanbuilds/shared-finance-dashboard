import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/figtree";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Our finances", template: "%s | Our finances" } };
export const viewport: Viewport = {
  viewportFit: "cover", // use the whole iPhone screen, so globals.css can fit around its edges
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0a7a5a" },
    { media: "(prefers-color-scheme: dark)", color: "#0b4f3c" },
  ],
};
// Every page is built per request: nothing private is ever stored as a file
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Without a choice, the look follows the device
  const chosen = (await cookies()).get("theme")?.value;
  const theme = chosen === "dark" || chosen === "light" ? chosen : undefined;
  return (
    <html lang="en" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
