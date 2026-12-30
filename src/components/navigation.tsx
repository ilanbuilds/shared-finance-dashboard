"use client";
import Link from "next/link";
import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Each icon is one line drawing on a 24 by 24 grid, shown only on phones
const PAGES = [
  ["/", "Overview", "M4 11l8-7 8 7v9h-5v-6H9v6H4z"],
  ["/spending", "Spending", "M11 4a8 8 0 1 0 9 9h-9zM15 4a6 6 0 0 1 5 5h-5z"],
  ["/budgets", "Budgets", "M4 7h16M4 7v3h11V7M4 15h16M4 15v3h7v-3"],
  ["/bills", "Bills", "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4"],
] as const;
// On phones these are behind "More", so the main buttons can be big
const MORE = [["/transactions", "Transactions"], ["/savings", "Savings"], ["/accounts", "Accounts"]] as const;

/** Page links. They keep whichever person you're looking at. */
export function Pages() {
  const path = usePathname();
  const view = useSearchParams().get("view");
  const [open, setOpen] = useState(false);
  const inMore = MORE.some(([href]) => href === path);
  const to = (href: string) => (view ? `${href}?view=${encodeURIComponent(view)}` : href);
  const close = () => setOpen(false);
  return (
    <nav className="pages" aria-label="Pages" onKeyDown={(e) => e.key === "Escape" && close()}>
      {PAGES.map(([href, label, icon]) => (
        <Link
          key={href}
          href={to(href)}
          onClick={close}
          aria-current={path === href ? "page" : undefined}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
          {label}
        </Link>
      ))}
      <div className="rest" id="more-pages" data-open={open}>
        {MORE.map(([href, label]) => (
          <Link key={href} href={to(href)} onClick={close} aria-current={path === href ? "page" : undefined}>{label}</Link>
        ))}
      </div>
      <button
        type="button" className="more" data-current={inMore} aria-expanded={open} aria-controls="more-pages"
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.5" /></svg>
        More
      </button>
    </nav>
  );
}

export function People({ owners }: { owners: string[] }) {
  const path = usePathname();
  const params = useSearchParams();
  const current = owners.find((o) => o === params.get("view")) ?? null;
  const link = (owner: string | null) => {
    const next = new URLSearchParams(params);
    if (owner) next.set("view", owner);
    else next.delete("view");
    const query = next.toString();
    return query ? `${path}?${query}` : path;
  };
  return (
    <nav className="people" aria-label="Whose finances">
      {[null, ...owners].map((owner) => (
        <Link key={owner ?? "both"} href={link(owner)} aria-current={owner === current ? "true" : undefined}>
          {owner ?? "Both"}
        </Link>
      ))}
    </nav>
  );
}
