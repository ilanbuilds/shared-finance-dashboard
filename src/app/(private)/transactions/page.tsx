import type { Metadata } from "next";
import { TransactionList, type Row } from "@/components/transaction-list";
import { loadView } from "@/lib/data";
import { flowOf } from "@/lib/finance";

export const metadata: Metadata = { title: "Transactions" };

export default async function Transactions({ searchParams }: {
  searchParams: Promise<{ view?: string; month?: string; category?: string; show?: string }>;
}) {
  const params = await searchParams;
  const view = await loadView(params.view);
  const rows: Row[] = view.transactions.map((t) => ({
    id: t.id, date: t.date, cents: t.cents, description: t.description, category: t.category,
    account: view.owner ? t.account : `${t.owner}, ${t.account}`,
    transfer: flowOf(t) === "transfer", internal: t.internal && !t.fixed,
    unclear: t.unclear, fixed: t.fixed, merchantFixed: !!t.merchantFixed,
  }));
  return (
    <section className="panel">
      <div className="panel-head"><h1>Transactions</h1></div>
      <TransactionList
        // A new link should start with its own filters, not the old ones
        key={JSON.stringify(params)}
        rows={rows}
        categories={view.categories}
        start={{ month: params.month ?? "", category: params.category ?? "", show: params.show ?? "" }}
      />
    </section>
  );
}
