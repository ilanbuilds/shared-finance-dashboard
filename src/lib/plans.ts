// Budgets and bills. Like finance.ts, nothing here touches the database or the
// screen, so each rule can be tested on its own.
import { daysBetween, flowOf, shiftMonth, spendingByCategory, type Transaction } from "./finance.ts";

// ---- Budgets ----

export interface Budget {
  id: string;
  owner: string | null; // null means shared
  category: string;
  cents: number; // per month
}

export interface BudgetStatus extends Budget {
  spent: number;
  left: number; // negative when over
  state: "under" | "near" | "over";
}

const NEAR = 0.9;

/** Budgets for one month, the most used first. */
export function budgetStatus(transactions: Transaction[], budgets: Budget[], month: string): BudgetStatus[] {
  const spending = new Map(spendingByCategory(transactions, month).map((r) => [r.category, r.cents]));
  return budgets
    .map((b): BudgetStatus => {
      const spent = Math.max(spending.get(b.category) ?? 0, 0);
      const state = spent > b.cents ? "over" : spent >= b.cents * NEAR ? "near" : "under";
      return { ...b, spent, left: b.cents - spent, state };
    })
    .sort((a, b) => b.spent / b.cents - a.spent / a.cents || a.category.localeCompare(b.category));
}

export interface Average { category: string; cents: number }

/** Typical monthly spending: the average of up to 3 full months before this one. */
export function averageSpending(transactions: Transaction[], month: string): Average[] {
  const first = transactions.map((t) => t.date.slice(0, 7)).sort()[0];
  const months = [-1, -2, -3].map((by) => shiftMonth(month, by)).filter((m) => first && m >= first);
  const totals = new Map<string, number>();
  for (const m of months) {
    for (const row of spendingByCategory(transactions, m)) {
      totals.set(row.category, (totals.get(row.category) ?? 0) + row.cents);
    }
  }
  return [...totals]
    .map(([category, cents]) => ({ category, cents: Math.round(cents / months.length) }))
    .filter((r) => r.cents > 0)
    .sort((a, b) => b.cents - a.cents);
}

// ---- Bills and subscriptions ----

export interface ManualBill {
  id: string;
  owner: string | null;
  name: string;
  cents: number;
  dueDay: number; // 1 to 31
  subscription: boolean;
}

export interface Bill {
  id: string; // a transaction in it, or the typed-in bill's own ID
  owner: string | null;
  name: string;
  cents: number; // what to expect next, always positive
  varies: boolean;
  yearly: boolean;
  subscription: boolean;
  manual: boolean;
  hidden: boolean;
  last: string | null;
  next: string;
  /** How much the price rose with the latest charge, or 0. */
  increase: number;
  /**
   * upcoming: not due yet. waiting: due, but the bank hasn't updated since.
   * missing: the bank has updated and the charge isn't there.
   */
  state: "upcoming" | "waiting" | "missing";
}

const SUBSCRIPTIONS = ["Subscriptions", "Apple Services", "Health & Fitness"];
// Real bills whose amount can change a lot from month to month
const CAN_VARY = ["Rent & Housing", "Utilities", "Insurance", "Student Loans", "Credit Card Payments"];
const GRACE_DAYS = 5; // weekends and slow posting
const ENDED_DAYS = 35; // this long without an expected charge means it stopped

/** The same day in a later month, or that month's last day if it's shorter. */
export function addMonths(date: string, by: number, day = Number(date.slice(8))): string {
  const month = shiftMonth(date.slice(0, 7), by);
  const length = new Date(Date.parse(`${shiftMonth(month, 1)}-01`) - 86_400_000).getUTCDate();
  return `${month}-${String(Math.min(day, length)).padStart(2, "0")}`;
}

const middle = (numbers: number[]) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)]!;

/** "monthly", "yearly" or null, judged by the latest charges (oldest first). */
function rhythm(charges: Transaction[]): "monthly" | "yearly" | null {
  const recent = charges.slice(-5);
  const gaps = recent.slice(1).map((t, i) => daysBetween(recent[i]!.date, t.date));
  const amounts = recent.map((t) => -t.cents);
  const usual = middle(amounts);
  const steady = (within: number) => amounts.every((a) => Math.abs(a - usual) <= usual * within);
  if (gaps.length >= 2 && gaps.every((g) => g >= 24 && g <= 38)) {
    return CAN_VARY.includes(charges.at(-1)!.category) || steady(0.35) ? "monthly" : null;
  }
  const [lastGap] = gaps.slice(-1);
  if (gaps.length === 1 && lastGap! >= 350 && lastGap! <= 380 && steady(0.35)) return "yearly";
  return null;
}

/** Find charges that repeat every month or year. */
export function findBills(
  transactions: Transaction[], manual: ManualBill[], today: string,
  /** The latest date each account's bank has reported on. */
  through: (t: Transaction) => string = () => today,
): Bill[] {
  const merchants = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.cents >= 0 || flowOf(t) !== "expense" || !t.merchant) continue;
    const key = `${t.owner}|${t.merchant}`;
    merchants.set(key, [...(merchants.get(key) ?? []), t]);
  }

  const bills: Bill[] = [];
  for (const unsorted of merchants.values()) {
    const all = unsorted.toSorted((a, b) => a.date.localeCompare(b.date));
    // One company can charge for several things, so also try each exact price
    const groups = rhythm(all) ? [all] : [...Map.groupBy(all, (t) => t.cents).values()];
    for (const charges of groups) {
      const every = rhythm(charges);
      // Two matching prices a year apart prove nothing at a shop you use often
      if (!every || (every === "yearly" && groups.length > 1)) continue;
      const last = charges.at(-1)!;
      const next = addMonths(last.date, every === "yearly" ? 12 : 1);
      const known = through(last);
      if (daysBetween(next, known) > ENDED_DAYS) continue;

      const amounts = charges.slice(-4).map((t) => -t.cents);
      const latest = amounts.at(-1)!;
      const earlier = amounts.slice(0, -1);
      // A one-time price change isn't "varying": all the earlier ones match
      const varies = amounts.length > 2 && new Set(earlier).size > 1 && new Set(amounts.slice(-2)).size > 1;
      bills.push({
        id: charges.find((t) => t.notBill)?.id ?? last.id,
        owner: last.owner,
        name: last.description,
        cents: varies ? Math.round(amounts.reduce((sum, a) => sum + a, 0) / amounts.length) : latest,
        varies,
        yearly: every === "yearly",
        subscription: SUBSCRIPTIONS.includes(last.category),
        manual: false,
        hidden: charges.some((t) => t.notBill),
        last: last.date,
        next,
        increase: varies ? 0 : Math.max(latest - (earlier.at(-1) ?? latest), 0),
        state: next > today ? "upcoming" : daysBetween(next, known) > GRACE_DAYS ? "missing" : "waiting",
      });
    }
  }
  for (const m of manual) {
    const thisMonth = addMonths(today, 0, m.dueDay);
    bills.push({
      id: m.id, owner: m.owner, name: m.name, cents: m.cents, varies: false, yearly: false,
      subscription: m.subscription, manual: true, hidden: false, last: null,
      next: thisMonth >= today ? thisMonth : addMonths(today, 1, m.dueDay), increase: 0, state: "upcoming",
    });
  }
  return bills.sort((a, b) => a.next.localeCompare(b.next) || a.name.localeCompare(b.name));
}

/** What bills cost, leaving out hidden ones. */
export function billTotals(bills: Bill[], today: string) {
  const month = today.slice(0, 7);
  const shown = bills.filter((b) => !b.hidden);
  const sum = (list: Bill[], amount = (b: Bill) => b.cents) => list.reduce((total, b) => total + amount(b), 0);
  const perMonth = (b: Bill) => (b.yearly ? Math.round(b.cents / 12) : b.cents);
  return {
    monthly: sum(shown, perMonth),
    subscriptionsYearly: sum(shown.filter((b) => b.subscription), (b) => (b.yearly ? b.cents : b.cents * 12)),
    toCome: sum(shown.filter((b) => b.next.slice(0, 7) <= month)),
  };
}
