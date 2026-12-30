import type { Metadata } from "next";
import { billAmount } from "@/components/bill-rows";
import { BillForm, HideBill, RemoveBill } from "@/components/plan-forms";
import { loadView, today } from "@/lib/data";
import { day, dollars, dollarsAndCents, shortDay } from "@/lib/format";
import { billTotals, type Bill } from "@/lib/plans";

export const metadata: Metadata = { title: "Bills" };

function when(b: Bill) {
  if (b.state === "missing") return `Expected ${day(b.next)}, not seen`;
  if (b.state === "waiting") return `Due ${shortDay(b.next)}, waiting for the next bank update`;
  return `Next ${b.yearly ? day(b.next) : shortDay(b.next)}`;
}

export default async function Bills({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = await loadView((await searchParams).view);
  const totals = billTotals(view.bills, today());
  const shown = view.bills.filter((b) => !b.hidden);
  const hidden = view.bills.filter((b) => b.hidden);
  const typed = new Map(view.manualBills.map((b) => [b.id, b]));

  const list = (bills: Bill[]) => (
    <ul className="accounts bills">
      {bills.map((b) => {
        const manual = typed.get(b.id);
        return (
          <li key={b.id}>
            <div className="line"><strong>{b.name}</strong><strong className="number">{billAmount(b)}</strong></div>
            <div className="line muted">
              <span className={b.state === "missing" ? "problem" : undefined}>{when(b)}</span>
              <span>{b.yearly ? "Yearly" : "Monthly"}{!view.owner && `, ${b.owner ?? "both of you"}`}</span>
            </div>
            {b.increase > 0 && <p className="note">Went up by {dollarsAndCents(b.increase)} with the latest charge.</p>}
            <details>
              <summary>Edit<span className="skip"> {b.name}</span></summary>
              {manual ? (
                <>
                  <BillForm
                    key={JSON.stringify(manual)} owners={view.owners}
                    bill={{ id: b.id, name: b.name, cents: b.cents, day: manual.dueDay, owner: b.owner ?? "", subscription: b.subscription }}
                  />
                  <RemoveBill id={b.id} />
                </>
              ) : (
                <>
                  <p className="muted small">Found in your transactions. The latest charge was {day(b.last!)}.</p>
                  <HideBill id={b.id} hide />
                </>
              )}
            </details>
          </li>
        );
      })}
    </ul>
  );
  const bills = shown.filter((b) => !b.subscription);
  const subscriptions = shown.filter((b) => b.subscription);

  return (
    <>
      <section className="panel">
        <h1 className="spaced">{view.owner ? `${view.owner}'s bills and subscriptions` : "Bills and subscriptions"}</h1>
        <dl className="figures three">
          <div><dt>Typical month</dt><dd>{dollars(totals.monthly)}</dd></div>
          <div><dt>Still due this month</dt><dd>{dollars(totals.toCome)}</dd></div>
          <div><dt>Subscriptions per year</dt><dd>{dollars(totals.subscriptionsYearly)}</dd></div>
        </dl>
      </section>
      <div className="side-by-side">
        <section className="panel">
          <h2>Bills</h2>
          {bills.length ? list(bills) : <p>None found yet. A bill appears after three monthly charges.</p>}
        </section>
        <section className="panel">
          <h2>Subscriptions</h2>
          {subscriptions.length ? list(subscriptions) : <p>None found yet. A subscription appears after three monthly charges.</p>}
        </section>
      </div>
      <section className="panel">
        <h2>Is a bill missing?</h2>
        <p className="muted">Add anything your connected accounts don't show, such as a bill paid in cash.</p>
        <details className="add">
          <summary>Add a bill</summary>
          <BillForm owners={view.owners} />
        </details>
      </section>
      {hidden.length > 0 && (
        <section className="panel">
          <h2>Not bills</h2>
          <ul className="accounts">
            {hidden.map((b) => <li key={b.id} className="line"><span>{b.name}</span><HideBill id={b.id} hide={false} /></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
