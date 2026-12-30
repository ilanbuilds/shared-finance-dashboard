import type { Metadata } from "next";
import { Months } from "@/components/charts";
import { loadView } from "@/lib/data";
import { monthly } from "@/lib/finance";
import { dollars, percent, shortMonth } from "@/lib/format";

export const metadata: Metadata = { title: "Savings" };

export default async function Savings({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = await loadView((await searchParams).view);
  const months = monthly(view.transactions).slice(-12);
  if (!months.length) return <section className="panel"><h1>Savings</h1><p>No transactions yet.</p></section>;

  const sum = (key: "netSaved" | "invested" | "income" | "savedIn" | "savedOut") =>
    months.reduce((total, m) => total + m[key], 0);
  const income = sum("income");
  const saved = sum("netSaved");

  return (
    <>
      <section className="panel">
      <div className="worth-head"><div>
        <h1>Saved in the last {months.length === 1 ? "month" : `${months.length} months`}</h1>
        <p className="figure">{dollars(saved)}</p>
      </div></div>
      <dl className="figures">
        <div><dt>Put in</dt><dd>{dollars(sum("savedIn"))}</dd></div>
        <div><dt>Taken out</dt><dd>{dollars(sum("savedOut"))}</dd></div>
        <div><dt>Savings rate</dt><dd>{income > 0 ? percent(saved / income) : "No income"}</dd></div>
        <div><dt>Sent to investments</dt><dd>{dollars(sum("invested"))}</dd></div>
      </dl>
      </section>

      <section className="panel">
        <h2>Net saved each month</h2>
        <Months label="Net saved" points={months.map((m) => ({ date: m.month, cents: m.netSaved }))} />
      </section>

      <section className="panel">
        <h2>Month by month</h2>
        <div className="scroll" tabIndex={0} role="region" aria-label="Month by month">
          <table>
            <thead>
              <tr>
                <th scope="col">Month</th><th scope="col" className="number">Put in</th>
                <th scope="col" className="number">Taken out</th><th scope="col" className="number">Invested</th>
                <th scope="col" className="number">Rate</th>
              </tr>
            </thead>
            <tbody>
              {months.toReversed().map((m) => (
                <tr key={m.month}>
                  <th scope="row">{shortMonth(m.month)}</th>
                  <td className="number">{dollars(m.savedIn)}</td>
                  <td className="number">{dollars(m.savedOut)}</td>
                  <td className="number">{dollars(m.invested)}</td>
                  <td className="number">{m.savingsRate === null ? "No income" : percent(m.savingsRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="muted small">
        Savings rate is the money you put into savings, minus what you took out, divided by income.
        Investments are listed separately and aren't part of the rate.
      </p>
    </>
  );
}
