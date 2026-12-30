import type { Metadata } from "next";
import Link from "next/link";
import { BudgetBar } from "@/components/budget-bar";
import { BudgetForm, NewBudget, RemoveBudget } from "@/components/plan-forms";
import { loadView, today } from "@/lib/data";
import { monthly } from "@/lib/finance";
import { dollars, monthName } from "@/lib/format";
import { withView } from "@/lib/links";
import { averageSpending, budgetStatus } from "@/lib/plans";

export const metadata: Metadata = { title: "Budgets" };

/** How much of a month has passed, from 0 to 1. */
function shareOfMonth(date: string) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return day / new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export default async function Budgets({ searchParams }: { searchParams: Promise<{ view?: string; month?: string }> }) {
  const params = await searchParams;
  const view = await loadView(params.view);
  const now = today();
  const thisMonth = now.slice(0, 7);
  const months = [...new Set([...monthly(view.transactions).map((m) => m.month), thisMonth])].sort();
  const month = months.includes(params.month ?? "") ? params.month! : thisMonth;
  const before = months[months.indexOf(month) - 1];
  const after = months[months.indexOf(month) + 1];
  const to = (m: string) => withView(`/budgets?month=${m}`, view.owner);

  const budgets = budgetStatus(view.transactions, view.budgets, month);
  const through = month === thisMonth ? shareOfMonth(now) : undefined;
  const sum = (pick: (b: (typeof budgets)[number]) => number) => budgets.reduce((total, b) => total + pick(b), 0);
  const cents = sum((b) => b.cents);
  const spent = sum((b) => b.spent);
  const usual = new Map(averageSpending(view.transactions, thisMonth).map((a) => [a.category, a.cents]));
  const taken = new Set(view.budgets.map((b) => b.category));
  // Where you spend the most comes first
  const choices = view.spendingCategories
    .filter((c) => !taken.has(c))
    .map((category) => ({ category, usual: usual.get(category) ?? 0 }))
    .sort((a, b) => b.usual - a.usual);

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <h1>{view.owner ? `${view.owner}'s budgets` : "Shared budgets"} for {monthName(month)}</h1>
          <nav aria-label="Month">
            {before && <Link href={to(before)}>Earlier</Link>}
            {after && <Link href={to(after)}>Later</Link>}
          </nav>
        </div>
        {budgets.length ? (
          <>
            <dl className="figures three">
              <div><dt>Budgeted</dt><dd>{dollars(cents)}</dd></div>
              <div><dt>Spent</dt><dd>{dollars(spent)}</dd></div>
              <div><dt>{spent > cents ? "Over" : "Left"}</dt><dd className={spent > cents ? "problem" : "saved"}>{dollars(Math.abs(cents - spent))}</dd></div>
            </dl>
            <ul className="budgets full">
              {budgets.map((b) => (
                <li key={b.id}>
                  <BudgetBar
                    budget={b} through={through}
                    name={<Link href={withView(`/transactions?month=${month}&category=${encodeURIComponent(b.category)}`, view.owner)}>{b.category}</Link>}
                  />
                  <details>
                    <summary>Edit<span className="skip"> {b.category}</span></summary>
                    <BudgetForm owner={b.owner} category={b.category} cents={b.cents} />
                    <RemoveBudget id={b.id} />
                  </details>
                </li>
              ))}
            </ul>
            {through !== undefined && <p className="muted small">The line on each bar marks today. A bar past the line is running ahead of the month.</p>}
          </>
        ) : <p>No budgets yet. Add one below to see how the month is going.</p>}
      </section>

      <section className="panel">
        <h2>Add a budget</h2>
        <NewBudget owner={view.owner} choices={choices} />
      </section>
      <p className="muted small">
        {view.owner
          ? `These budgets count only ${view.owner}'s spending. Choose Both for the ones you share.`
          : "Shared budgets count spending from both of you. Choose a name at the top for that person's own budgets."}
      </p>
    </>
  );
}
