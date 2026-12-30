// An invented couple for the public demo. Alex, Sam, their banks and their
// local shops don't exist. Everything is worked out from today's date, so the
// demo never looks out of date, and past months never change.
import type { Account, Finances, Item, Run } from "./data.ts";
import type { CategoryKind, DatedValue, Transaction } from "./finance.ts";

const CATEGORIES: Record<string, CategoryKind> = {
  "Between Our Accounts": "transfer", "Credit Card Payments": "by_sign", "Gas": "by_sign",
  "Groceries": "by_sign", "Health & Fitness": "by_sign", "Income": "income", "Insurance": "by_sign",
  "Investments": "transfer", "Medical": "by_sign", "Other": "by_sign", "Rent & Housing": "by_sign",
  "Restaurants": "by_sign", "Savings Contributions": "transfer", "Savings Withdrawals": "transfer",
  "Shopping": "by_sign", "Student Loans": "by_sign", "Subscriptions": "by_sign", "Take Out": "by_sign",
  "Tax Refunds": "by_sign", "Transfers": "by_sign", "Travel": "by_sign", "Uncategorized": "by_sign",
  "Utilities": "by_sign",
};

const DAY = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

/** Random-looking numbers that are the same every time for the same seed. */
function dice(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return {
    between: (low: number, high: number) => low + next() * (high - low),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!,
  };
}

interface Setup extends Omit<Account, "lastSuccess" | "problem" | "values" | "active" | "connected" | "needsReview"> {
  balance: number; // dollars today
  growth: number; // dollars a week
  wobble: number; // how far it moves around that line
}
const ACCOUNTS: Setup[] = [
  { id: "a-checking", owner: "Alex", name: "Everyday Checking", institution: "Harbor Bank", kind: "checking", balance: 6420, growth: 22, wobble: 380 },
  { id: "a-savings", owner: "Alex", name: "Rainy Day Savings", institution: "Harbor Bank", kind: "savings", balance: 14250, growth: 65, wobble: 0 },
  { id: "a-brokerage", owner: "Alex", name: "Brokerage", institution: "Northstar", kind: "investment", balance: 23900, growth: 160, wobble: 450 },
  { id: "a-loan", owner: "Alex", name: "Student Loan", institution: "Ed Servicing", kind: "loan", balance: -11800, growth: 46, wobble: 0 },
  { id: "s-checking", owner: "Sam", name: "Checking", institution: "Valley Credit Union", kind: "checking", balance: 4875, growth: 14, wobble: 260 },
  { id: "s-card", owner: "Sam", name: "Travel Card", institution: "Meridian", kind: "credit card", balance: -1130, growth: 0, wobble: 300 },
  { id: "s-retirement", owner: "Sam", name: "Retirement 401(k)", institution: "Fieldstone", kind: "investment", balance: 58200, growth: 330, wobble: 800 },
];
const WEEKS = 30;

export function sampleFinances(today: string): Finances {
  const latest = addDays(today, -2); // banks report a couple of days late
  const transactions = sampleTransactions(today, latest);
  return {
    owners: ["Alex", "Sam"],
    accounts: ACCOUNTS.map(({ balance, growth, wobble, ...account }, index) => {
      const broken = account.id === "a-brokerage"; // shows how a lost connection looks
      const roll = dice(index + 1);
      const values: DatedValue[] = [];
      for (let week = WEEKS - 1; week >= (broken ? 2 : 0); week--) {
        const noise = week ? roll.between(-wobble, wobble) : 0;
        values.push({ date: addDays(latest, -7 * week), cents: Math.round((balance - growth * week + noise) * 100) });
      }
      return {
        ...account, active: true, connected: true, needsReview: account.id === "s-retirement",
        lastSuccess: broken ? addDays(today, -16) : latest,
        problem: broken ? "The bank needs you to sign in again on SimpleFIN" : null,
        values,
      };
    }),
    items: ([
      ["item-car", null, "Family car", "vehicle", false, 17500, -1500],
      ["item-loan", null, "Car loan", "loan", true, 6900, -1100],
      ["item-piano", "Sam", "Piano", "other", false, 3200, 0],
    ] as const).map(([id, owner, name, kind, isDebt, dollars, change]): Item => ({
      id, owner, name, kind, isDebt, archived: false,
      values: [
        { date: addDays(latest, -7 * (WEEKS - 1)), cents: (dollars - change) * 100 },
        { date: addDays(today, -20), cents: dollars * 100 },
      ],
    })),
    transactions,
    categories: Object.keys(CATEGORIES),
    spendingCategories: Object.keys(CATEGORIES).filter((name) => CATEGORIES[name] === "by_sign"),
    budgets: ([
      [null, "Groceries", 400], [null, "Restaurants", 150], [null, "Shopping", 350], [null, "Gas", 150],
      ["Alex", "Groceries", 400], ["Sam", "Take Out", 180],
    ] as const).map(([owner, category, dollars]) => ({
      id: `${owner ?? "both"}-${category}`, owner, category, cents: dollars * 100,
    })),
    manualBills: [{ id: "bill-dog", owner: null, name: "Dog walker", cents: 120_00, dueDay: 28, subscription: false }],
  };
}

function sampleTransactions(today: string, latest: string): Transaction[] {
  const accounts = new Map(ACCOUNTS.map((a) => [a.id, a]));
  const list: Transaction[] = [];
  const add = (
    accountId: string, date: string, dollars: number, description: string, category: string,
    transfer: "" | "matched" | "unclear" = "",
  ) => {
    if (date > latest) return;
    const account = accounts.get(accountId)!;
    list.push({
      id: `t${list.length}`, owner: account.owner, account: account.name, accountKind: account.kind,
      date, cents: Math.round(dollars * 100), description, category, categoryKind: CATEGORIES[category]!,
      fixed: false, merchantFixed: category === "Rent & Housing", merchant: description, notBill: false,
      internal: transfer === "matched", unclear: transfer === "unclear",
    });
  };

  const [year, month] = today.split("-").map(Number) as [number, number];
  for (let back = 13; back >= 0; back--) {
    const first = new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
    const on = (day: number) => addDays(first, day - 1);
    // Seeded by the month itself, so it looks the same whenever you visit
    const roll = dice(Number(first.slice(0, 7).replace("-", "")));

    for (const day of [1, 15]) {
      add("a-checking", on(day), 2450, "HARBORLIGHT DESIGN PAYROLL", "Income");
      add("s-checking", on(day), 2180, "VALLEY HEALTH DIRECT DEP", "Income");
    }
    add("a-checking", on(2), -1150, "OAKRIDGE APARTMENTS", "Rent & Housing");
    add("s-checking", on(2), -600, "ZELLE PAYMENT TO ALEX", "Transfers", "matched");
    add("a-checking", on(3), 600, "ZELLE PAYMENT FROM SAM", "Transfers", "matched");
    const saving = roll.pick([200, 300, 300, 400]);
    add("a-checking", on(5), -saving, "ONLINE TRANSFER TO SAV", "Savings Contributions", "matched");
    add("a-savings", on(5), saving, "ONLINE TRANSFER FROM CHK", "Uncategorized", "matched");
    add("a-checking", on(6), -250, "NORTHSTAR INVEST TRANSFER", "Investments");
    add("a-checking", on(9), -142.18, "SHIELD AUTO INSURANCE", "Insurance");
    add("a-checking", on(12), -31, "FOUNDRY GYM", "Health & Fitness");
    add("a-checking", on(14), -210, "STUDENT LOAN PAYMENT", "Student Loans");
    add("s-checking", on(18), -roll.between(62, 128), "CITY POWER AND LIGHT", "Utilities");

    const card: [day: number, dollars: number, name: string, category: string][] = [
      // The latest charge is higher, to show a price rise
      [4, addDays(on(4), 31) > latest ? 19.99 : 17.99, "NETFLIX", "Subscriptions"],
      [4, 11.99, "SPOTIFY", "Subscriptions"],
    ];
    const shop = (times: number, low: number, high: number, names: string[], category: string) =>
      Array.from({ length: times }, (): (typeof card)[number] =>
        [Math.floor(roll.between(1, 27)), roll.between(low, high), roll.pick(names), category]);
    for (const [day, dollars, name, category] of shop(4, 38, 120, ["GREENLEAF MARKET", "CORNER PANTRY"], "Groceries")) {
      add("a-checking", on(day), -dollars, name, category);
    }
    for (const [day, dollars, name, category] of shop(3, 34, 58, ["SUMMIT FUEL", "WAREHOUSE GAS"], "Gas")) {
      add("s-checking", on(day), -dollars, name, category);
    }
    card.push(
      ...shop(5, 14, 46, ["NOODLE EXPRESS", "TACO CART"], "Take Out"),
      ...shop(4, 16, 140, ["AMAZON", "TARGET"], "Shopping"),
      ...shop(2, 48, 110, ["LANTERN BISTRO"], "Restaurants"),
    );
    for (const [day, dollars, name, category] of card) add("s-card", on(day), -dollars, name, category);
    // The card is paid off each month from checking
    const spent = card.reduce((sum, [, dollars]) => sum + Math.round(dollars * 100), 0) / 100;
    add("s-checking", on(27), -spent, "MERIDIAN E-PAYMENT", "Credit Card Payments", "matched");
    add("s-card", on(28), spent, "PAYMENT THANK YOU", "Credit Card Payments", "matched");
  }

  // A trip paid for out of savings, a tax refund, and things to sort out
  const trip = `${addDays(today, -150).slice(0, 7)}-10`;
  add("s-card", trip, -1284.6, "BLUEBIRD AIR", "Travel");
  add("a-checking", addDays(trip, 1), 1500, "ONLINE TRANSFER FROM SAV", "Savings Withdrawals", "matched");
  add("a-savings", addDays(trip, 1), -1500, "ONLINE TRANSFER TO CHK", "Uncategorized", "matched");
  for (const days of [40, 405]) add("s-card", addDays(today, -days), -89, "TRAILHEAD MEMBERSHIP", "Uncategorized");
  add("s-checking", addDays(today, -260), 812, "TREASURY TAX REF", "Tax Refunds");
  add("s-card", addDays(today, -9), -64.2, "BLUE HERON POTTERY", "Uncategorized");
  add("s-card", addDays(today, -17), -38.75, "MAPLE ST HARDWARE", "Uncategorized");
  add("s-checking", addDays(today, -20), -175, "VENMO PAYMENT", "Transfers", "unclear");
  add("a-savings", addDays(today, -19), 175, "MOBILE DEPOSIT", "Uncategorized", "unclear");

  return list.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function sampleHealth(today: string): { problems: string[]; runs: Run[] } {
  const runs: [weeks: number, Run["status"], number, string[]][] = [
    [0, "partial", 11, ["simplefin.bank_login"]], [1, "success", 23, []],
    [2, "failed", 0, ["simplefin.unreachable"]], [3, "success", 14, []],
  ];
  return {
    problems: ["simplefin.bank_login"],
    runs: runs.map(([weeks, status, added, problems]) => ({
      id: String(weeks), date: addDays(today, -2 - 7 * weeks), status, added, problems,
    })),
  };
}
