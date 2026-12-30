import type { Metadata } from "next";
import { AccountForm, ArchiveButton, ItemForm } from "@/components/account-forms";
import { loadView, type Item } from "@/lib/data";
import { day, dollars } from "@/lib/format";
import { ITEM_TYPES } from "@/lib/item-types";

export const metadata: Metadata = { title: "Accounts" };

const typeOf = (item: Item) =>
  ITEM_TYPES.find((t) => t.kind === item.kind && t.isDebt === item.isDebt) ?? ITEM_TYPES[4]!;

export default async function Accounts({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = await loadView((await searchParams).view);
  const items = view.items.filter((i) => !i.archived);
  const archived = view.items.filter((i) => i.archived);

  return (
    <>
      <h1 className="skip">Accounts</h1>
      <section className="panel">
        <h2>From your banks</h2>
        {view.accounts.length === 0 && <p>No banks connected yet.</p>}
        <ul className="accounts">
          {view.accounts.map((a) => {
            const latest = a.values.at(-1);
            const cents = latest && (a.kind === "loan" ? -Math.abs(latest.cents) : latest.cents);
            return (
              <li key={a.id}>
                <div className="line">
                  <strong>{a.name}</strong>
                  <strong className="number">{cents === undefined ? "No balance yet" : dollars(cents)}</strong>
                </div>
                <p className="muted">
                  {a.owner}, {a.institution}, {a.kind}
                  {latest && `. Balance from ${day(latest.date)}`}
                  {!a.active && ". Not in use"}
                </p>
                {a.problem && (
                  <p className="problem">{a.problem}. {latest && "This is the last balance we received."}</p>
                )}
                {a.needsReview && <p className="note">The type was guessed. Check it and save.</p>}
                <details open={a.needsReview}>
                  <summary>Edit</summary>
                  <AccountForm id={a.id} kind={a.kind} active={a.active} />
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="panel">
        <h2>Added by you</h2>
        {items.length === 0 && <p>Add a car, a home, cash or a loan so it counts toward net worth.</p>}
        <ul className="accounts">
          {items.map((i) => {
            const latest = i.values.at(-1);
            return (
              <li key={i.id}>
                <div className="line">
                  <strong>{i.name}</strong>
                  <strong className="number">{dollars((i.isDebt ? -1 : 1) * (latest?.cents ?? 0))}</strong>
                </div>
                <p className="muted">
                  {i.owner ?? "Together"}, {typeOf(i).label.toLowerCase()}
                  {latest && `. Value from ${day(latest.date)}`}
                </p>
                <details>
                  <summary>Edit</summary>
                  <ItemForm
                    // Reload the form's starting values after a save
                    key={JSON.stringify(i)}
                    owners={view.owners}
                    item={{ id: i.id, name: i.name, owner: i.owner ?? "", type: typeOf(i).value, cents: latest?.cents ?? 0 }}
                  />
                  <ArchiveButton id={i.id} archive />
                </details>
              </li>
            );
          })}
        </ul>
        <details className="add">
          <summary>Add something you own or owe</summary>
          <ItemForm owners={view.owners} />
        </details>
      </section>

      {archived.length > 0 && (
        <section className="panel">
          <h2>Archived</h2>
          <ul className="accounts">
            {archived.map((i) => (
              <li key={i.id} className="line"><span>{i.name}</span><ArchiveButton id={i.id} archive={false} /></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
