import "server-only";
import { cache } from "react";
import { decrypt } from "./crypto.ts";
import { pool } from "./db.ts";
import {
  groupOf, type AccountKind, type CategoryKind, type DatedValue, type Holding,
  type ItemKind, type Transaction,
} from "./finance.ts";
import { findBills, type Budget, type ManualBill } from "./plans.ts";
import { explained } from "./problems.ts";
import { sampleFinances, sampleHealth } from "./sample.ts";
import { isDemo, requireUser } from "./session.ts";

export interface Account {
  id: string;
  owner: string;
  name: string;
  institution: string;
  kind: AccountKind;
  active: boolean;
  connected: boolean;
  needsReview: boolean;
  lastSuccess: string | null; // date
  problem: string | null;
  values: DatedValue[];
}

export interface Item {
  id: string;
  owner: string | null;
  name: string;
  kind: ItemKind;
  isDebt: boolean;
  archived: boolean;
  values: DatedValue[]; // as typed, so debts are positive here
}

export interface Finances {
  owners: string[];
  accounts: Account[];
  items: Item[];
  transactions: Transaction[]; // newest first
  categories: string[];
  spendingCategories: string[]; // the ones that can have a budget
  budgets: Budget[];
  manualBills: ManualBill[];
}

/** Today's date where you live, since the server may be elsewhere. Set TIME_ZONE to choose. */
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: process.env.TIME_ZONE || "UTC" }).format(new Date());

/** Load and decrypt everything. Always checks who's asking first. */
export const loadFinances = cache(async (): Promise<Finances> => {
  await requireUser();
  if (isDemo()) return sampleFinances(today());
  return explained(readEverything);
});

async function readEverything(): Promise<Finances> {
  const db = pool();
  const [accounts, balances, items, itemValues, transactions, categories, budgets, manualBills] = await Promise.all([
    db.query(`SELECT account_id, owner, name_enc, institution_enc, kind, active, needs_review,
                     feed_key IS NOT NULL AS connected, last_success_at::date::text AS last_success,
                     last_error
              FROM accounts ORDER BY owner, created_at, account_id`),
    db.query(`SELECT account_id, as_of::text AS date, balance_enc FROM balances ORDER BY as_of`),
    db.query(`SELECT item_id, owner, name_enc, kind, is_debt, archived_at IS NOT NULL AS archived
              FROM manual_items ORDER BY created_at, item_id`),
    db.query(`SELECT item_id, as_of::text AS date, value_enc FROM manual_values ORDER BY as_of`),
    // Investments and loans count by balance only, never as spending
    db.query(`SELECT t.transaction_id, t.account_id, t.posted_on::text AS date, t.amount_enc,
                     t.description_enc, t.internal_transfer, t.transfer_unclear,
                     t.merchant_key, t.not_a_bill,
                     t.category_override IS NOT NULL AS fixed,
                     f.category IS NOT NULL AS merchant_fixed, c.category, c.kind AS category_kind
              FROM transactions t
              JOIN accounts a USING (account_id)
              LEFT JOIN merchant_fixes f USING (merchant_key)
              JOIN categories c
                ON c.category = COALESCE(t.category_override, f.category, t.category)
              WHERE a.kind NOT IN ('investment', 'loan')
              ORDER BY t.posted_on DESC, t.transaction_id`),
    db.query(`SELECT category, kind FROM categories ORDER BY category`),
    db.query(`SELECT budget_id, owner, category, amount_enc FROM budgets`),
    db.query(`SELECT bill_id, owner, name_enc, amount_enc, due_day, subscription
              FROM manual_bills ORDER BY created_at, bill_id`),
  ]);

  const valuesOf = (rows: Record<string, string>[], key: string, column: string, context: string) => {
    const result = new Map<string, DatedValue[]>();
    for (const row of rows) {
      const id = row[key]!;
      const cents = Number(decrypt(row[column]!, `${context}:${id}:${row.date}`));
      result.set(id, [...(result.get(id) ?? []), { date: row.date!, cents }]);
    }
    return result;
  };
  const accountValues = valuesOf(balances.rows, "account_id", "balance_enc", "balances.balance");
  const manualValues = valuesOf(itemValues.rows, "item_id", "value_enc", "manual_values.value");

  const accountList: Account[] = accounts.rows.map((row) => ({
    id: row.account_id,
    owner: row.owner,
    name: decrypt(row.name_enc, `accounts.name:${row.account_id}`),
    institution: decrypt(row.institution_enc, `accounts.institution:${row.account_id}`),
    kind: row.kind,
    active: row.active,
    connected: row.connected,
    needsReview: row.needs_review,
    lastSuccess: row.last_success,
    problem: row.last_error,
    values: accountValues.get(row.account_id) ?? [],
  }));
  const byId = new Map(accountList.map((a) => [a.id, a]));

  return {
    owners: [...new Set(accountList.map((a) => a.owner))].sort(),
    accounts: accountList,
    items: items.rows.map((row) => ({
      id: row.item_id,
      owner: row.owner,
      name: decrypt(row.name_enc, `manual_items.name:${row.item_id}`),
      kind: row.kind,
      isDebt: row.is_debt,
      archived: row.archived,
      values: manualValues.get(row.item_id) ?? [],
    })),
    transactions: transactions.rows.map((row) => {
      const account = byId.get(row.account_id)!;
      return {
        id: row.transaction_id,
        owner: account.owner,
        account: account.name,
        accountKind: account.kind,
        date: row.date,
        cents: Number(decrypt(row.amount_enc, `transactions.amount:${row.transaction_id}`)),
        description: decrypt(row.description_enc, `transactions.description:${row.transaction_id}`),
        category: row.category,
        categoryKind: row.category_kind as CategoryKind,
        fixed: row.fixed,
        merchantFixed: row.merchant_fixed,
        internal: row.internal_transfer,
        merchant: row.merchant_key,
        notBill: row.not_a_bill,
        unclear: row.transfer_unclear && !row.fixed,
      };
    }),
    categories: categories.rows.map((row) => row.category),
    spendingCategories: categories.rows
      .filter((row) => row.kind === "expense" || row.kind === "by_sign").map((row) => row.category),
    budgets: budgets.rows.map((row) => ({
      id: row.budget_id,
      owner: row.owner,
      category: row.category,
      cents: Number(decrypt(row.amount_enc, `budgets.amount:${row.budget_id}`)),
    })),
    manualBills: manualBills.rows.map((row) => ({
      id: row.bill_id,
      owner: row.owner,
      name: decrypt(row.name_enc, `manual_bills.name:${row.bill_id}`),
      cents: Number(decrypt(row.amount_enc, `manual_bills.amount:${row.bill_id}`)),
      dueDay: row.due_day,
      subscription: row.subscription,
    })),
  };
}

export interface Run {
  id: string;
  date: string;
  status: "running" | "success" | "partial" | "failed";
  added: number;
  problems: string[];
}

/** How the services are doing: current problem codes and recent updates. */
export async function loadHealth(): Promise<{ problems: string[]; runs: Run[] }> {
  await requireUser();
  if (isDemo()) return sampleHealth(today());
  return explained(async () => {
    const limit = Number(process.env.DATABASE_LIMIT_MB || 1024);
    const [problems, runs] = await Promise.all([
      pool().query("SELECT code FROM current_problems($1) ORDER BY code", [limit]),
      pool().query(`SELECT run_id AS id, started_at::date::text AS date, status, added, problems
                    FROM sync_runs ORDER BY run_id DESC LIMIT 10`),
    ]);
    return { problems: problems.rows.map((row) => row.code), runs: runs.rows };
  });
}

/** Bank accounts and typed-in items in one list, ready to add up. */
export function holdingsOf({ accounts, items }: Finances): Holding[] {
  return [
    ...accounts.filter((a) => a.active).map((a) => ({
      id: a.id,
      owner: a.owner,
      group: groupOf(a.kind),
      // Some banks report a loan as a positive number
      values: a.kind === "loan"
        ? a.values.map((v) => ({ ...v, cents: -Math.abs(v.cents) }))
        : a.values,
    })),
    ...items.filter((i) => !i.archived).map((i) => ({
      id: i.id,
      owner: i.owner,
      group: groupOf(i.kind, i.isDebt),
      values: i.isDebt ? i.values.map((v) => ({ ...v, cents: -v.cents })) : i.values,
    })),
  ];
}

/** The latest date each account's bank has reported on, to tell "late" from "not updated yet". */
function reportedThrough({ accounts, transactions }: Finances) {
  const key = (x: { owner: string }, account: string) => `${x.owner}|${account}`;
  const dates = new Map<string, string>();
  for (const a of accounts) if (a.connected && a.lastSuccess) dates.set(key(a, a.name), a.lastSuccess);
  // Newest first, so the first one seen is the latest
  for (const t of transactions) if (!dates.has(key(t, t.account))) dates.set(key(t, t.account), t.date);
  return (t: Transaction) => dates.get(key(t, t.account)) ?? t.date;
}

/** The finances for one person, or for both of you. */
export async function loadView(who: string | undefined) {
  const all = await loadFinances();
  const owner = all.owners.find((name) => name === who) ?? null;
  const mine = <T extends { owner: string | null }>(list: T[]) =>
    owner ? list.filter((x) => x.owner === owner) : list;
  return {
    owner,
    owners: all.owners,
    accounts: mine(all.accounts),
    items: mine(all.items),
    transactions: mine(all.transactions),
    holdings: mine(holdingsOf(all)),
    categories: all.categories,
    spendingCategories: all.spendingCategories,
    // Shared budgets are measured against both of you, personal ones against one
    budgets: all.budgets.filter((b) => b.owner === owner),
    manualBills: mine(all.manualBills),
    bills: findBills(mine(all.transactions), mine(all.manualBills), today(), reportedThrough(all)),
  };
}
export type View = Awaited<ReturnType<typeof loadView>>;
