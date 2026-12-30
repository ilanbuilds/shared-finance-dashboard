import Link from "next/link";
import { BillRows } from "@/components/bill-rows";
import { BudgetBar } from "@/components/budget-bar";
import { AccountRail } from "@/components/account-rail";
import { History } from "@/components/charts";
import { colorOf, SpendingRing } from "@/components/spending-ring";
import { notices, type Notice } from "@/lib/attention";
import { loadFinances, loadHealth, loadView, today } from "@/lib/data";
import { flowOf, monthly, netWorth, spendingByCategory } from "@/lib/finance";
import { day, dollars, dollarsAndCents, monthName, shortDay, signed } from "@/lib/format";
import { accountGroups, mainCategories } from "@/lib/groups";
import { withView } from "@/lib/links";
import { budgetStatus } from "@/lib/plans";

const FIRST_NOTICES = 3;

function Notices({ list, owner }: { list: Notice[]; owner: string | null }) {
  return (
    <ul>
      {list.map((n) => (
        <li key={n.text} className={n.serious ? "serious" : undefined}>
          <span>{n.serious && <span className="skip">Problem: </span>}{n.text}</span>
          <Link href={withView(n.href, owner)}>{n.action}</Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Overview({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = await loadView((await searchParams).view);
  const worth = netWorth(view.holdings);
  const months = monthly(view.transactions);
  const now = today();
  // Before the first transaction of a new month, keep showing the last one
  const month = months.findLast((m) => m.month <= now.slice(0, 7));
  const budgets = budgetStatus(view.transactions, view.budgets, now.slice(0, 7));
  const attention = notices(view, now, (await loadHealth()).problems, { budgets, bills: view.bills });
  const upcoming = view.bills.filter((b) => !b.hidden && b.state !== "missing").slice(0, 5);

  if (!view.holdings.length && !view.transactions.length) {
    return (
      <section className="panel">
        <h1>Nothing to show yet</h1>
        <p>Connect a bank, or <Link href="/accounts">add something you own</Link> to start.</p>
      </section>
    );
  }

  const groups = accountGroups(view);
  const owned = groups.reduce((sum, g) => sum + Math.max(g.total, 0), 0);
  const main = mainCategories((await loadFinances()).transactions);
  const spending = month ? spendingByCategory(view.transactions, month.month).filter((r) => r.cents > 0) : [];
  const title = month ? monthName(month.month) : "This month";
  const most = month ? Math.max(month.income, month.expenses, 1) : 1;
  const bar = (cents: number) => ({ width: `${(Math.max(cents, 0) / most) * 100}%` });

  return (
    <div className="overview">
      <div className="feed">
        <section className="panel worth">
          <div className="worth-head">
            <div>
              <h1>{view.owner ? `${view.owner}'s net worth` : "Net worth"}</h1>
              <p className="hero">{dollars(worth.total)}</p>
              {worth.change !== null && (
                <p className="muted">
                  {worth.change === 0 ? "No change" : (
                    <strong className={worth.change > 0 ? "saved" : "problem"}>
                      {worth.change > 0 ? "Up" : "Down"} {dollars(Math.abs(worth.change))}
                    </strong>
                  )}
                  {" "}since {day(worth.changeSince!)}
                </p>
              )}
            </div>
            <dl className="pair">
              <div><dt>You own</dt><dd>{dollars(owned)}</dd></div>
              <div><dt>You owe</dt><dd>{dollars(owned - worth.total)}</dd></div>
            </dl>
          </div>
          {worth.history.length > 1
            ? <History points={worth.history} />
            : <p>The chart starts after the second weekly update.</p>}
          {view.owner && <p className="muted small">Things you own or owe together are only counted under Both.</p>}
        </section>

        {attention.length > 0 && (
          <section className="panel attention">
            <h2>Needs attention</h2>
            <Notices list={attention.slice(0, FIRST_NOTICES)} owner={view.owner} />
            {attention.length > FIRST_NOTICES && (
              <details>
                <summary>Show {attention.length - FIRST_NOTICES} more</summary>
                <Notices list={attention.slice(FIRST_NOTICES)} owner={view.owner} />
              </details>
            )}
          </section>
        )}

        <section className="panel">
          <div className="panel-head">
            <h2>Spending</h2>
            <Link href={withView("/spending", view.owner)}>See all</Link>
          </div>
          {month && spending.length ? (
            <div className="ring-and-list">
              <SpendingRing rows={spending} main={main} total={month.expenses} caption={title} />
              <ul className="legend">
                {spending.slice(0, 6).map((r) => (
                  <li key={r.category}>
                    <i className={colorOf(r.category, main)} />
                    <Link href={withView(`/transactions?month=${month.month}&category=${encodeURIComponent(r.category)}`, view.owner)}>{r.category}</Link>
                    <span className="number">{dollars(r.cents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p>Nothing spent yet this month.</p>}
        </section>

        <div className="side-by-side">
          <section className="panel">
            <div className="panel-head">
              <h2>Budgets</h2>
              <Link href={withView("/budgets", view.owner)}>{budgets.length ? "See all" : "Set a budget"}</Link>
            </div>
            {budgets.length ? (
              <ul className="budgets">
                {budgets.slice(0, 4).map((b) => <li key={b.id}><BudgetBar budget={b} /></li>)}
              </ul>
            ) : <p className="muted">Choose a monthly limit for a category and track it here.</p>}
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>Upcoming bills</h2>
              <Link href={withView("/bills", view.owner)}>See all</Link>
            </div>
            {upcoming.length ? <BillRows bills={upcoming} /> : <p className="muted">Bills appear after three monthly charges.</p>}
          </section>
        </div>

        <section className="panel flow">
          <h2>{title}{month?.month === now.slice(0, 7) && " so far"}</h2>
          {month ? (
            <dl>
              <div><dt>Money in</dt><dd>{dollars(month.income)}</dd><i className="in" style={bar(month.income)} /></div>
              <div><dt>Money out</dt><dd>{dollars(month.expenses)}</dd><i className="out" style={bar(month.expenses)} /></div>
              <div className="total"><dt>Left over</dt><dd className={month.left < 0 ? "problem" : "saved"}>{signed(month.left)}</dd></div>
            </dl>
          ) : <p>No transactions yet.</p>}
        </section>

        <section className="panel recent">
          <div className="panel-head">
            <h2>Recent transactions</h2>
            <Link href={withView("/transactions", view.owner)}>See all</Link>
          </div>
          <ul>
            {view.transactions.slice(0, 6).map((t) => {
              const transfer = flowOf(t) === "transfer";
              return (
                <li key={t.id}>
                  <span className="muted">{shortDay(t.date)}</span>
                  <span className="what">{t.description}</span>
                  <span className="muted kind">{t.internal && !t.fixed ? "Between your accounts" : t.category}</span>
                  <span className={t.cents > 0 && !transfer ? "number saved" : "number"}>{t.cents > 0 && "+"}{dollarsAndCents(t.cents)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <AccountRail groups={groups} total={worth.total} today={now} owner={view.owner} />
    </div>
  );
}
