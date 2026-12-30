import type { Account, Item } from "./data.ts";
import type { Holding, Transaction } from "./finance.ts";
import { flowOf } from "./finance.ts";

const ORDER = ["Cash", "Savings", "Credit cards", "Loans", "Investments", "Property"] as const;
type Title = (typeof ORDER)[number];

export interface Line {
  id: string;
  name: string;
  detail: string;
  cents: number | null; // null means no balance yet
  date: string | null;
  problem: boolean;
}
export interface AccountGroup { title: Title; total: number; lines: Line[] }

function titleOf(kind: Account["kind"] | Item["kind"], isDebt = false): Title {
  if (kind === "credit card") return "Credit cards";
  if (isDebt || kind === "loan") return "Loans";
  if (kind === "checking" || kind === "cash") return "Cash";
  if (kind === "savings") return "Savings";
  if (kind === "investment") return "Investments";
  return "Property";
}

/** Everything in net worth, grouped for the account list. The totals add up to net worth. */
export function accountGroups(
  view: { owner: string | null; accounts: Account[]; items: Item[]; holdings: Holding[] },
): AccountGroup[] {
  const latest = new Map(view.holdings.map((h) => [h.id, h.values.at(-1)]));
  const lines: [Title, Line][] = [
    ...view.accounts.filter((a) => a.active).map((a): [Title, Line] => [titleOf(a.kind), {
      id: a.id, name: a.name, detail: view.owner ? a.institution : `${a.owner}, ${a.institution}`,
      cents: latest.get(a.id)?.cents ?? null,
      date: a.lastSuccess ?? latest.get(a.id)?.date ?? null, problem: !!a.problem,
    }]),
    ...view.items.filter((i) => !i.archived).map((i): [Title, Line] => [titleOf(i.kind, i.isDebt), {
      id: i.id, name: i.name, detail: `${view.owner ? "" : `${i.owner ?? "Together"}, `}${view.owner ? "Added" : "added"} by you`,
      cents: latest.get(i.id)?.cents ?? null, date: latest.get(i.id)?.date ?? null, problem: false,
    }]),
  ];
  return ORDER.flatMap((title) => {
    const own = lines.filter(([t]) => t === title).map(([, line]) => line);
    return own.length ? [{ title, lines: own, total: own.reduce((sum, l) => sum + (l.cents ?? 0), 0) }] : [];
  });
}

export const SLICES = 5;

/**
 * The categories that get their own color: the biggest over time. Based on
 * everyone's full history, so a color never changes with the month or person.
 */
export function mainCategories(transactions: Transaction[]): string[] {
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (flowOf(t) === "expense" && t.category !== "Uncategorized") {
      totals.set(t.category, (totals.get(t.category) ?? 0) - t.cents);
    }
  }
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, SLICES).map(([category]) => category);
}
