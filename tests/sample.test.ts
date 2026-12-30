import { describe, expect, test } from "vitest";
import { sampleFinances } from "../src/lib/sample.ts";

const strip = (list: ReturnType<typeof sampleFinances>["transactions"]) =>
  list.map((t) => `${t.date} ${t.account} ${t.cents} ${t.description}`);

describe("the demo's invented couple", () => {
  const data = sampleFinances("2026-12-30");

  test("nothing is dated in the future", () => {
    for (const day of ["2026-12-30", "2027-03-01", "2028-02-29"]) {
      const { transactions, accounts, items } = sampleFinances(day);
      const dates = [...transactions, ...accounts.flatMap((a) => a.values), ...items.flatMap((i) => i.values)].map((x) => x.date);
      expect(dates.every((date) => date <= day)).toBe(true);
    }
  });

  test("a past month looks the same on a later visit", () => {
    const ordinary = (day: string) => strip(sampleFinances(day).transactions)
      .filter((line) => line.startsWith("2026-09") && !/NETFLIX|TRAILHEAD|VENMO|DEPOSIT|TAX REF|POTTERY|HARDWARE|BLUEBIRD|SAV|CHK/.test(line)).sort();
    expect(ordinary("2026-12-30")).toEqual(ordinary("2027-01-20"));
    expect(ordinary("2026-12-30").length).toBeGreaterThan(20);
  });

  test("matched transfers cancel out", () => {
    const months = [...new Set(data.transactions.map((t) => t.date.slice(0, 7)))].sort().slice(0, -1);
    for (const month of months) {
      const total = data.transactions.filter((t) => t.internal && t.date.startsWith(month)).reduce((sum, t) => sum + t.cents, 0);
      expect(total).toBe(0);
    }
  });
});
