import type { Metadata } from "next";
import Link from "next/link";
import { Months } from "@/components/charts";
import { colorOf, SpendingRing } from "@/components/spending-ring";
import { loadFinances, loadView, today } from "@/lib/data";
import { monthly, spendingByCategory } from "@/lib/finance";
import { dollars, monthName, signed } from "@/lib/format";
import { mainCategories } from "@/lib/groups";
import { withView } from "@/lib/links";

export const metadata: Metadata = { title: "Spending" };

export default async function Spending({ searchParams }: {
  searchParams: Promise<{ view?: string; month?: string }>;
}) {
  const params = await searchParams;
  const view = await loadView(params.view);
  const months = monthly(view.transactions);
  const current = months.find((m) => m.month === params.month) ?? months.at(-1);
  if (!current) return <section className="panel"><h1>Spending</h1><p>No transactions yet.</p></section>;

  const index = months.indexOf(current);
  const before = months[index - 1];
  const after = months[index + 1];
  const rows = spendingByCategory(view.transactions, current.month);
  const main = mainCategories((await loadFinances()).transactions);
  const partial = current.month === today().slice(0, 7);
  const to = (month: string) => withView(`/spending?month=${month}`, view.owner);

  return (
    <>
      <section className="panel">
      <div className="panel-head">
        <h1>Spending in {monthName(current.month)}</h1>
        <nav aria-label="Month">
          {before && <Link href={to(before.month)}>Earlier</Link>}
          {after && <Link href={to(after.month)}>Later</Link>}
        </nav>
      </div>
        {rows.length ? (
          <div className="ring-and-list top">
          <div>
            <SpendingRing rows={rows} main={main} total={current.expenses} caption={partial ? "so far" : "total"} />
            {before && <p className="muted small centered">{monthName(before.month)} was {dollars(before.expenses)}</p>}
          </div>
          <table className="bars">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col" className="number">Spent</th>
                {before && <th scope="col" className="number">Change from {monthName(before.month).split(" ")[0]}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.category}>
                  <th scope="row">
                    <span className="name"><i className={colorOf(r.category, main)} />
                    <Link href={withView(`/transactions?month=${current.month}&category=${encodeURIComponent(r.category)}`, view.owner)}>
                      {r.category}
                    </Link></span>
                  </th>
                  <td className="number">{dollars(r.cents)}</td>
                  {before && <td className="number muted">{signed(r.cents - r.previous)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        ) : <p>Nothing spent this month.</p>}
      </section>

      <section className="panel">
        <h2>Last 12 months</h2>
        <Months
          label="Spending" selected={current.month}
          points={months.slice(-12).map((m) => ({ date: m.month, cents: m.expenses }))}
        />
      </section>
      <p className="muted small">
        Transfers between your accounts, card payments, savings and investments aren't counted as spending.
        Refunds are counted as money in.
      </p>
    </>
  );
}
