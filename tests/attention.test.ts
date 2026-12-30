import { expect, test } from "vitest";
import { notices } from "@/lib/attention";
import type { Bill, BudgetStatus } from "@/lib/plans";

const nothing = { accounts: [], items: [], transactions: [] };
const budget = (category: string, left: number): BudgetStatus => ({
  id: category, owner: null, category, cents: 100_00, spent: 100_00 - left, left, state: left < 0 ? "over" : "under",
});
const bill = (changes: Partial<Bill>): Bill => ({
  id: "1", owner: "A", name: "NETFLIX", cents: 12_00, varies: false, yearly: false, subscription: true, manual: false,
  hidden: false, last: "2026-03-05", next: "2026-04-05", increase: 0, state: "upcoming", ...changes,
});
const texts = (budgets: BudgetStatus[], bills: Bill[]) =>
  notices(nothing, "2026-04-20", [], { budgets, bills }).map((n) => n.text);

test("budgets that are over share one line", () => {
  expect(texts([budget("Gas", -5_00), budget("Travel", 5_00)], [])).toEqual(["Gas is $5 over budget"]);
  expect(texts([budget("Gas", -5_00), budget("Travel", -1_00)], [])).toEqual(["Over budget: Gas, Travel"]);
});

test("missing bills and price rises are pointed out, but not for hidden bills", () => {
  expect(texts([], [bill({ state: "missing" })])).toEqual(["NETFLIX was expected Apr 5, 2026 and hasn't shown up"]);
  expect(texts([], [bill({ increase: 2_00 })])).toEqual(["NETFLIX went up by $2.00"]);
  expect(texts([], [bill({}), bill({ increase: 2_00, hidden: true })])).toEqual([]);
});
