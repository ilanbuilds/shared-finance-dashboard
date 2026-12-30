import type { Account, Item } from "./data.ts";
import { PROBLEMS } from "./problem-list.ts";
import { daysBetween, type Transaction } from "./finance.ts";
import { day, dollarsAndCents, dollars } from "./format.ts";
import type { Bill, BudgetStatus } from "./plans.ts";

export interface Notice {
  text: string;
  href: string;
  action: string;
  serious: boolean;
}

const LATE_DAYS = 10; // the update runs weekly, so 10 days means one was missed
const STALE_DAYS = 90; // typed-in values this old are worth another look

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function notices(
  view: { accounts: Account[]; items: Item[]; transactions: Transaction[] },
  today: string,
  problems: string[] = [],
  plans: { budgets: BudgetStatus[]; bills: Bill[] } = { budgets: [], bills: [] },
): Notice[] {
  // Problems with one bank are listed under that account below
  const list: Notice[] = problems
    .map((code) => PROBLEMS[code])
    .filter((p) => p && !p.perAccount)
    .map((p) => ({ text: `${p!.service}: ${p!.cause}`, href: "/status", action: "How to fix", serious: p!.urgent }));
  const accounts = view.accounts.filter((a) => a.active);

  for (const a of accounts) {
    if (a.problem) {
      list.push({ text: `${a.name}: ${a.problem}`, href: "/accounts", action: "See account", serious: true });
    } else if (a.connected && a.lastSuccess && daysBetween(a.lastSuccess, today) > LATE_DAYS) {
      list.push({
        text: `${a.name} hasn't updated in ${daysBetween(a.lastSuccess, today)} days`,
        href: "/accounts", action: "See account", serious: true,
      });
    }
  }
  const over = plans.budgets.filter((b) => b.state === "over");
  if (over.length) {
    list.push({
      text: over.length === 1
        ? `${over[0]!.category} is ${dollars(-over[0]!.left)} over budget`
        : `Over budget: ${over.map((b) => b.category).join(", ")}`,
      href: "/budgets", action: "See budgets", serious: false,
    });
  }
  for (const b of plans.bills.filter((b) => !b.hidden)) {
    if (b.state === "missing") {
      list.push({ text: `${b.name} was expected ${day(b.next)} and hasn't shown up`, href: "/bills", action: "See bill", serious: false });
    } else if (b.increase) {
      list.push({ text: `${b.name} went up by ${dollarsAndCents(b.increase)}`, href: "/bills", action: "See bill", serious: false });
    }
  }
  const missing = accounts.filter((a) => a.values.length === 0);
  if (missing.length) {
    list.push({
      text: `Net worth leaves out ${missing.map((a) => a.name).join(", ")} because there's no balance yet`,
      href: "/accounts", action: "See accounts", serious: false,
    });
  }
  const review = accounts.filter((a) => a.needsReview).length;
  if (review) {
    list.push({
      text: `${count(review, "new account needs its", "new accounts need their")} type checked`,
      href: "/accounts", action: "Check type", serious: false,
    });
  }
  const unclear = view.transactions.filter((t) => t.unclear).length;
  if (unclear) {
    list.push({
      text: `${count(unclear, "transaction", "transactions")} might be money moved between your accounts`,
      href: "/transactions?show=unclear", action: "Decide", serious: false,
    });
  }
  const uncategorized = view.transactions.filter((t) => t.category === "Uncategorized" && !t.internal).length;
  if (uncategorized) {
    list.push({
      text: `${count(uncategorized, "transaction has", "transactions have")} no category`,
      href: "/transactions?show=uncategorized", action: "Choose categories", serious: false,
    });
  }
  const old = view.items.filter((i) => {
    const last = i.values.at(-1);
    return !i.archived && last && daysBetween(last.date, today) > STALE_DAYS;
  });
  if (old.length) {
    list.push({
      text: `${old.map((i) => i.name).join(", ")}: value is over 3 months old`,
      href: "/accounts", action: "Update value", serious: false,
    });
  }
  return list;
}
