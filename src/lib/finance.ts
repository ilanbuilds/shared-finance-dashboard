// Every calculation on the site. Nothing here touches the database or the
// screen, so each rule can be tested on its own.

export type CategoryKind = "income" | "expense" | "transfer" | "by_sign";
export type AccountKind = "checking" | "savings" | "credit card" | "investment" | "loan";
export type ItemKind = "cash" | "investment" | "property" | "vehicle" | "loan" | "other";
export type Flow = "income" | "expense" | "transfer" | "other";

export interface Transaction {
  id: string;
  owner: string;
  account: string;
  accountKind: AccountKind;
  date: string; // YYYY-MM-DD
  cents: number; // negative means money out
  description: string;
  category: string;
  categoryKind: CategoryKind;
  fixed: boolean; // someone chose this category for this transaction
  internal: boolean; // matched as moving between your own accounts
  unclear: boolean; // might be, but needs a person to decide
  merchantFixed?: boolean; // someone chose this category for the merchant
  merchant?: string; // the same for every charge from one merchant; not readable
  notBill?: boolean; // someone said this isn't a bill
}

export interface DatedValue {
  date: string;
  cents: number;
}

/** Anything that counts toward net worth. Debts have negative values. */
export interface Holding {
  id: string;
  owner: string | null; // null means owned together
  group: Group;
  values: DatedValue[]; // oldest first
}

export const GROUPS = ["Cash", "Savings", "Investments", "Property", "Debt"] as const;
export type Group = (typeof GROUPS)[number];

export function groupOf(kind: AccountKind | ItemKind, isDebt = false): Group {
  if (isDebt || kind === "loan" || kind === "credit card") return "Debt";
  if (kind === "checking" || kind === "cash") return "Cash";
  if (kind === "savings") return "Savings";
  if (kind === "investment") return "Investments";
  return "Property";
}

/** How a transaction counts. A person's choice always beats an automatic one. */
export function flowOf(t: Transaction): Flow {
  if (!t.fixed && t.internal) return "transfer";
  // A payment arriving on a card pays off spending. It isn't income.
  if (t.accountKind === "credit card" && t.category === "Credit Card Payments" && t.cents > 0) {
    return "transfer";
  }
  if (t.categoryKind !== "by_sign") return t.categoryKind;
  if (t.cents < 0) return "expense";
  return t.cents > 0 ? "income" : "other";
}

export interface Month {
  month: string; // YYYY-MM
  income: number;
  expenses: number;
  left: number; // income - expenses
  savedIn: number;
  savedOut: number;
  netSaved: number;
  invested: number;
  savingsRate: number | null; // null when there was no income
}

/** Every month from first to last, including any with no transactions. */
export function monthly(transactions: Transaction[]): Month[] {
  const months = new Map<string, Month>();
  const dates = transactions.map((t) => t.date.slice(0, 7)).sort();
  const first = dates[0];
  const last = dates.at(-1);
  if (!first || !last) return [];
  for (let month = first; month <= last; month = shiftMonth(month, 1)) {
    months.set(month, {
      month, income: 0, expenses: 0, left: 0,
      savedIn: 0, savedOut: 0, netSaved: 0, invested: 0, savingsRate: null,
    });
  }
  for (const t of transactions) {
    const m = months.get(t.date.slice(0, 7))!;
    const flow = flowOf(t);
    if (flow === "income") m.income += t.cents;
    if (flow === "expense") m.expenses -= t.cents;
    // A matched transfer is counted from the savings account's side, whatever
    // the bank calls it. Otherwise rely on the category of the checking side,
    // where money leaving is negative, so flip it to read as "put in".
    if (t.accountKind === "savings") {
      if (t.internal && flow === "transfer") {
        if (t.cents > 0) m.savedIn += t.cents;
        else m.savedOut -= t.cents;
      }
    } else if (!t.internal) {
      if (t.category === "Savings Contributions") m.savedIn -= t.cents;
      if (t.category === "Savings Withdrawals") m.savedOut += t.cents;
    }
    if (t.category === "Investments") m.invested -= t.cents;
  }
  for (const m of months.values()) {
    m.left = m.income - m.expenses;
    m.netSaved = m.savedIn - m.savedOut;
    m.savingsRate = m.income > 0 ? m.netSaved / m.income : null;
  }
  return [...months.values()];
}

export interface CategoryTotal {
  category: string;
  cents: number;
  previous: number;
}

/** Spending by category for one month, next to the month before. */
export function spendingByCategory(transactions: Transaction[], month: string): CategoryTotal[] {
  const before = shiftMonth(month, -1);
  const totals = new Map<string, CategoryTotal>();
  for (const t of transactions) {
    const its = t.date.slice(0, 7);
    if ((its !== month && its !== before) || flowOf(t) !== "expense") continue;
    const total = totals.get(t.category) ?? { category: t.category, cents: 0, previous: 0 };
    if (its === month) total.cents -= t.cents;
    else total.previous -= t.cents;
    totals.set(t.category, total);
  }
  return [...totals.values()].sort((a, b) => b.cents - a.cents || b.previous - a.previous);
}

export function shiftMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The most recent value on or before a date. */
function valueOn(holding: Holding, date: string): number | undefined {
  return holding.values.findLast((v) => v.date <= date)?.cents;
}

export interface NetWorth {
  total: number;
  groups: Record<Group, number>;
  /** Change since the previous update, or null if there's nothing to compare. */
  change: number | null;
  changeSince: string | null;
  history: DatedValue[];
}

export function netWorth(holdings: Holding[]): NetWorth {
  const groups = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<Group, number>;
  for (const h of holdings) groups[h.group] += h.values.at(-1)?.cents ?? 0;
  const total = Object.values(groups).reduce((sum, cents) => sum + cents, 0);

  const dates = [...new Set(holdings.flatMap((h) => h.values.map((v) => v.date)))].sort();
  const history = dates.map((date) => ({
    date,
    cents: holdings.reduce((sum, h) => sum + (valueOn(h, date) ?? 0), 0),
  }));

  // Compare only what existed at both dates. Otherwise connecting an account
  // would look like you suddenly became richer.
  const previous = dates.at(-2) ?? null;
  const change = previous
    ? holdings.reduce((sum, h) => {
        const old = valueOn(h, previous);
        return old === undefined ? sum : sum + (h.values.at(-1)!.cents - old);
      }, 0)
    : null;
  return { total, groups, change, changeSince: previous, history };
}

/** Accept "1,234.50" or "$1234.5" and return whole cents, or null if invalid. */
export function parseMoney(text: string): number | null {
  const clean = text.trim().replace(/^\$/, "").replaceAll(",", "");
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
