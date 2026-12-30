import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { SubmitButton } from "@/components/submit-button";
import { auth } from "@/lib/auth";
import { isDemo } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

async function signIn() {
  "use server";
  const { url } = await auth().api.signInSocial({
    body: { provider: "google", callbackURL: "/", errorCallbackURL: "/sign-in" },
    headers: await headers(),
  });
  if (url) redirect(url);
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (isDemo()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="alone">
      <div className="panel">
      <Brand />
      <h1>Sign in to see your money together</h1>
      <p className="muted">This site is private. Only the two approved Google accounts can open it.</p>
      {error && (
        <p className="problem" role="alert">
          That didn't work. Use the Google account that was approved for this site.
        </p>
      )}
      <form action={signIn}>
        <SubmitButton>Sign in with Google</SubmitButton>
      </form>
      </div>
    </main>
  );
}
