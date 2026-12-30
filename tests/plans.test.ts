import { expect, test } from "vitest";
import { addMonths, averageSpending, billTotals, budgetStatus, findBills } from "@/lib/plans";
import type { Transaction } from "@/lib/finance";

const t = (date: string, dollars: number, changes: Partial<Transaction> = {}): Transaction => ({
  id: `${date}:${dollars}`, owner: "A", account: "Checking", accountKind: "checking", date,
  cents: Math.round(-dollars * 100), description: "NETFLIX", category: "Subscriptions", categoryKind: "by_sign",
  fixed: false, internal: false, unclear: false, merchant: "m1", ...changes,
});
const TODAY = "2026-04-20";
const monthly = (...dollars: number[]) => dollars.map((d, i) => t(`2026-0${i + 1}-05`, d));
const food = (date: string, dollars: number) => t(date, dollars, { category: "Groceries", merchant: "food" });

test("budgets compare one month's spending and show the fullest first", () => {
  const list = [food("2026-04-02", 95), food("2026-03-30", 500), t("2026-04-03", 30)];
  const budget = (category: string, cents: number) => ({ id: category, owner: null, category, cents });
  const result = budgetStatus(list, [budget("Gas", 50_00), budget("Groceries", 100_00), budget("Subscriptions", 20_00)], "2026-04");
  expect(result.map((b) => [b.category, b.left, b.state])).toEqual([
    ["Subscriptions", -10_00, "over"], ["Groceries", 5_00, "near"], ["Gas", 50_00, "under"],
  ]);
});

test("suggested budgets average full months only, and only months that exist", () => {
  expect(averageSpending([food("2026-02-10", 100), food("2026-03-10", 200), food("2026-04-10", 900)], "2026-04"))
    .toEqual([{ category: "Groceries", cents: 150_00 }]);
  expect(averageSpending([], "2026-04")).toEqual([]);
});

test("a repeating charge is a bill, and random shopping isn't", () => {
  const shop = ["2026-01-03", "2026-01-19", "2026-02-24", "2026-04-01"].map((d, i) => t(d, 20 + i * 30, { merchant: "shop" }));
  const bills = findBills([...monthly(10, 10, 10, 10), ...shop], [], TODAY);
  expect(bills).toHaveLength(1);
  expect(bills[0]).toMatchObject({ cents: 10_00, next: "2026-05-05", state: "upcoming", subscription: true, varies: false });
});

test("similar timing isn't enough if the amounts are all over the place, except for real bills", () => {
  const amounts = [20, 90, 35, 140];
  expect(findBills(monthly(...amounts), [], TODAY)).toEqual([]);
  const power = monthly(...amounts).map((x) => ({ ...x, category: "Utilities" }));
  expect(findBills(power, [], TODAY)[0]).toMatchObject({ varies: true, cents: 71_25, subscription: false });
});

test("two subscriptions from one company are found separately", () => {
  const second = ["2026-02-20", "2026-03-20", "2026-04-20"].map((d) => t(d, 3));
  expect(findBills([...monthly(10, 10, 10, 10), ...second], [], TODAY).map((b) => b.cents).sort()).toEqual([1000, 300]);
});

test("a price rise is reported once", () => {
  expect(findBills(monthly(10, 10, 10, 12), [], TODAY)[0]).toMatchObject({ cents: 12_00, increase: 2_00, varies: false });
  expect(findBills(monthly(10, 10, 12, 12), [], TODAY)[0]).toMatchObject({ cents: 12_00, increase: 0 });
});

test("a late charge waits for the bank, then is missing, then has ended", () => {
  const list = monthly(10, 10, 10); // next one due April 5
  const state = (through: string) => findBills(list, [], TODAY, () => through)[0]?.state;
  expect(state("2026-04-01")).toBe("waiting");
  expect(state("2026-04-08")).toBe("waiting");
  expect(state("2026-04-15")).toBe("missing");
  expect(findBills(list, [], "2026-06-01")).toEqual([]);
});

test("yearly charges, hidden bills, transfers and typed-in bills", () => {
  const yearly = [t("2025-04-10", 80, { merchant: "y" }), t("2026-04-10", 80, { merchant: "y" })];
  expect(findBills(yearly, [], TODAY)[0]).toMatchObject({ yearly: true, next: "2027-04-10" });

  const hidden = monthly(10, 10, 10, 10).map((x, i) => (i === 1 ? { ...x, notBill: true } : x));
  expect(findBills(hidden, [], TODAY)[0]).toMatchObject({ hidden: true, id: hidden[1]!.id });
  expect(findBills(monthly(10, 10, 10, 10).map((x) => ({ ...x, internal: true })), [], TODAY)).toEqual([]);

  const typed = { id: "x", owner: null, name: "Water", cents: 60_00, dueDay: 31, subscription: false };
  expect(findBills([], [typed], TODAY)[0]).toMatchObject({ next: "2026-04-30", manual: true });
  const totals = billTotals(findBills([...yearly, ...hidden], [typed], TODAY), TODAY);
  expect(totals).toEqual({ monthly: 60_00 + 6_67, subscriptionsYearly: 80_00, toCome: 60_00 });
});

test("the same price a year apart at a regular shop isn't a yearly bill", () => {
  const visits = [t("2025-04-10", 25), t("2025-06-02", 40), t("2025-11-20", 31), t("2026-04-10", 25)];
  expect(findBills(visits, [], TODAY)).toEqual([]);
});

test("short months use their last day", () => {
  expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
});
