import type { ItemKind } from "./finance.ts";

/** What you can add by hand on the Accounts page. */
export const ITEM_TYPES: { value: string; label: string; kind: ItemKind; isDebt: boolean }[] = [
  { value: "cash", label: "Cash", kind: "cash", isDebt: false },
  { value: "investment", label: "Investment or retirement", kind: "investment", isDebt: false },
  { value: "property", label: "Property", kind: "property", isDebt: false },
  { value: "vehicle", label: "Vehicle", kind: "vehicle", isDebt: false },
  { value: "other-asset", label: "Something else you own", kind: "other", isDebt: false },
  { value: "loan", label: "Loan", kind: "loan", isDebt: true },
  { value: "other-debt", label: "Something else you owe", kind: "other", isDebt: true },
];
