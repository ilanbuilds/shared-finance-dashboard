import { expect, test } from "vitest";
import { accountGroups, mainCategories } from "@/lib/groups";
import { netWorth, type Transaction } from "@/lib/finance";

const account = (id: string, kind: string, extra = {}) => ({
  id, owner: "A", name: id, institution: "Bank", kind, active: true, connected: true,
  needsReview: false, lastSuccess: "2026-01-02", problem: null, values: [], ...extra,
}) as never;

test("the account list adds up to net worth", () => {
  const holdings = [
    { id: "check", owner: "A", group: "Cash", values: [{ date: "2026-01-01", cents: 500 }] },
    { id: "card", owner: "A", group: "Debt", values: [{ date: "2026-01-01", cents: -200 }] },
    { id: "car", owner: null, group: "Property", values: [{ date: "2026-01-01", cents: 900 }] },
  ] as never;
  const groups = accountGroups({
    owner: null, holdings,
    accounts: [account("check", "checking"), account("card", "credit card"), account("new", "savings"), account("old", "checking", { active: false })],
    items: [{ id: "car", owner: null, name: "Car", kind: "vehicle", isDebt: false, archived: false, values: [] }],
  });
  expect(groups.map((g) => [g.title, g.total])).toEqual([["Cash", 500], ["Savings", 0], ["Credit cards", -200], ["Property", 900]]);
  expect(groups.reduce((sum, g) => sum + g.total, 0)).toBe(netWorth(holdings).total);
  expect(groups[0]!.lines).toHaveLength(1);
  expect(groups[1]!.lines[0]!.cents).toBeNull();
});

test("colors go to the biggest spending categories, never to transfers", () => {
  const t = (category: string, cents: number, categoryKind = "expense") =>
    ({ category, cents, categoryKind, accountKind: "checking", internal: false, fixed: false }) as Transaction;
  expect(mainCategories([t("Food", -5), t("Rent", -90), t("Transfers", -500, "transfer"), t("Uncategorized", -80)]))
    .toEqual(["Rent", "Food"]);
});
