import { expect, test } from "vitest";
import {
  flowOf, groupOf, monthly, netWorth, parseMoney, shiftMonth, spendingByCategory,
  type Holding, type Transaction,
} from "@/lib/finance";
import { isAllowed } from "@/lib/allowed";
import examples from "../tools/tests/shared_examples.json";

const t = (changes: Partial<Transaction>): Transaction => ({
  id: "1", owner: "A", account: "Checking", accountKind: "checking", date: "2026-01-05",
  cents: -100, description: "", category: "Groceries", categoryKind: "by_sign",
  fixed: false, internal: false, unclear: false, ...changes,
});

test.each(examples.classify)("counts $category $cents like Python does", (example) => {
  expect(flowOf(t(example as Partial<Transaction>))).toBe(example.expected);
});

test("a person's choice beats automatic transfer matching", () => {
  expect(flowOf(t({ internal: true }))).toBe("transfer");
  expect(flowOf(t({ internal: true, fixed: true }))).toBe("expense");
});

test("paying each other and paying a card change neither income nor spending", () => {
  const base = [t({ cents: 5000, category: "Income", categoryKind: "income" }), t({ cents: -900 })];
  const moves = [
    t({ cents: -2000, category: "Transfers", internal: true }),
    t({ cents: 2000, category: "Transfers", internal: true, owner: "B" }),
    t({ cents: -900, category: "Credit Card Payments", internal: true }),
    t({ cents: 900, category: "Credit Card Payments", accountKind: "credit card" }),
  ];
  expect(monthly([...base, ...moves])).toEqual(monthly(base));
});

test("months keep the sign when savings are withdrawn, and gaps are filled", () => {
  const saving = { categoryKind: "transfer" as const };
  const result = monthly([
    t({ date: "2026-01-05", cents: 100_00, category: "Income", categoryKind: "income" }),
    t({ date: "2026-01-06", cents: -10_00, category: "Savings Contributions", ...saving }),
    t({ date: "2026-01-07", cents: 30_00, category: "Savings Withdrawals", ...saving }),
    t({ date: "2026-03-01", cents: -5_00, category: "Investments", ...saving }),
  ]);
  expect(result.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
  expect(result[0]).toMatchObject({ netSaved: -20_00, savingsRate: -0.2, left: 100_00 });
  expect(result[2]).toMatchObject({ invested: 5_00, savingsRate: null });
});

test("a matched transfer to savings counts once, whatever the bank calls it", () => {
  const [month] = monthly([
    t({ cents: -400, category: "Savings Contributions", categoryKind: "transfer", internal: true }),
    t({ cents: 400, accountKind: "savings", category: "Uncategorized", internal: true }),
    t({ cents: 150, category: "Transfers", internal: true }),
    t({ cents: -150, accountKind: "savings", category: "Transfers", internal: true }),
  ]);
  expect(month).toMatchObject({ savedIn: 400, savedOut: 150, netSaved: 250, income: 0, expenses: 0 });
});

test("spending compares with the month before, across a new year", () => {
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  expect(spendingByCategory([
    t({ cents: -300 }), t({ date: "2025-12-31", cents: -100 }),
    t({ date: "2025-12-31", cents: -50, category: "Gas" }), t({ date: "2025-11-01", cents: -999 }),
  ], "2026-01")).toEqual([
    { category: "Groceries", cents: 300, previous: 100 },
    { category: "Gas", cents: 0, previous: 50 },
  ]);
});

const holding = (id: string, values: [string, number][], kind: Holding["group"] = "Cash"): Holding => ({
  id, owner: "A", group: kind, values: values.map(([date, cents]) => ({ date, cents })),
});

test("net worth subtracts debt and carries old values forward", () => {
  const result = netWorth([
    holding("cash", [["2026-01-01", 1000], ["2026-01-08", 1500]]),
    holding("loan", [["2026-01-01", -400]], "Debt"),
  ]);
  expect(result.total).toBe(1100);
  expect(result.groups).toMatchObject({ Cash: 1500, Debt: -400 });
  expect(result.history.map((h) => h.cents)).toEqual([600, 1100]);
  expect(result.change).toBe(500);
});

test("connecting an account isn't reported as a gain", () => {
  const result = netWorth([
    holding("old", [["2026-01-01", 1000], ["2026-01-08", 1010]]),
    holding("new", [["2026-01-08", 9000]]),
  ]);
  expect(result.total).toBe(10_010);
  expect(result.change).toBe(10);
  expect(netWorth([]).change).toBeNull();
});

test("account types land in the right group", () => {
  expect(groupOf("credit card")).toBe("Debt");
  expect(groupOf("other", true)).toBe("Debt");
  expect(groupOf("vehicle")).toBe("Property");
});

test("typed amounts are read exactly or refused", () => {
  expect(parseMoney("$1,234.5")).toBe(123_450);
  expect(parseMoney("0.07")).toBe(7);
  for (const bad of ["", "-5", "1.234", "abc", "1e9", "5 dollars"]) expect(parseMoney(bad)).toBeNull();
});

test("only verified, listed emails are allowed, and an empty list allows nobody", () => {
  process.env.ALLOWED_EMAILS = "a@example.com, B@Example.com";
  expect(isAllowed("b@example.com", true)).toBe(true);
  expect(isAllowed("a@example.com", false)).toBe(false);
  expect(isAllowed("c@example.com", true)).toBe(false);
  expect(isAllowed("example.com", true)).toBe(false);
  process.env.ALLOWED_EMAILS = "";
  expect(isAllowed("", true)).toBe(false);
  expect(isAllowed("a@example.com", true)).toBe(false);
});
