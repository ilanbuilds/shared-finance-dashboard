import { signOut } from "@/app/actions";
import { Brand } from "@/components/brand";
import { Pages, People } from "@/components/navigation";
import { ThemeButton } from "@/components/theme-button";
import { SubmitButton } from "@/components/submit-button";
import { loadFinances } from "@/lib/data";
import { isDemo, requireUser } from "@/lib/session";

export default async function PrivateLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const { owners } = await loadFinances();
  return (
    <div className="shell">
      <a className="skip" href="#content">Skip to content</a>
      <header>
        <Brand />
        <Pages />
        {owners.length > 1 && <People owners={owners} />}
        <div className="session">
          <ThemeButton />
          {isDemo() ? <p>Made-up data</p> : (
            <form action={signOut}><SubmitButton quiet>Sign out</SubmitButton></form>
          )}
        </div>
      </header>
      <main id="content">{children}</main>
    </div>
  );
}
