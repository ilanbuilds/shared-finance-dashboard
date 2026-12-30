"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { today } from "@/lib/data";
import { pool } from "@/lib/db";
import { parseMoney, type ItemKind } from "@/lib/finance";
import { ITEM_TYPES } from "@/lib/item-types";
import { isDemo, requireUser } from "@/lib/session";

// Every save starts with requireUser(). Anyone can send a request to these,
// so nothing that arrives is trusted until it has been checked.

export interface Result {
  ok: boolean;
  message: string;
}
const DEMO = "This is a demo with made-up data, so changes aren't saved.";
const failed = (message: string): Result => ({ ok: false, message });

function done(message: string): Result {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

/** An empty category means "go back to the automatic one". */
export async function saveCategory(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const id = text(form, "id");
  const category = text(form, "category") || null;
  const everywhere = text(form, "scope") === "merchant";

  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      `SELECT merchant_key, internal_transfer OR transfer_unclear AS maybe_transfer
       FROM transactions WHERE transaction_id = $1`,
      [id],
    );
    const known = category
      ? (await client.query("SELECT 1 FROM categories WHERE category = $1", [category])).rowCount
      : 1;
    if (!found.rowCount || !known) {
      await client.query("ROLLBACK");
      return failed("That transaction or category no longer exists. Reload the page and try again.");
    }
    const { merchant_key, maybe_transfer } = found.rows[0];
    if (everywhere) {
      if (category) {
        await client.query(
          `INSERT INTO merchant_fixes (merchant_key, category) VALUES ($1, $2)
           ON CONFLICT (merchant_key) DO UPDATE SET category = excluded.category`,
          [merchant_key, category],
        );
      } else {
        await client.query("DELETE FROM merchant_fixes WHERE merchant_key = $1", [merchant_key]);
      }
    }
    // A choice on one transaction also settles whether it's a transfer
    const own = everywhere && !maybe_transfer ? null : category;
    await client.query(
      "UPDATE transactions SET category_override = $2, updated_at = now() WHERE transaction_id = $1",
      [id, own],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (!category) return done("Automatic category restored");
  return done(everywhere ? "Saved for this merchant from now on" : "Category saved");
}

async function ownerOrNull(name: string): Promise<string | null | undefined> {
  if (!name) return null;
  const found = await pool().query("SELECT 1 FROM accounts WHERE owner = $1 LIMIT 1", [name]);
  return found.rowCount ? name : undefined;
}

export async function saveItem(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const id = text(form, "id") || randomUUID();
  const isNew = !text(form, "id");
  const name = text(form, "name");
  const type = ITEM_TYPES.find((t) => t.value === text(form, "type"));
  const cents = parseMoney(text(form, "value"));
  const owner = await ownerOrNull(text(form, "owner"));
  if (!name || name.length > 80) return failed("Enter a name of up to 80 characters.");
  if (!type) return failed("Choose a type.");
  if (cents === null) return failed("Enter the value as a positive amount, such as 12,500.");
  if (owner === undefined) return failed("Choose who it belongs to.");

  const date = today();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const values = [id, owner, encrypt(name, `manual_items.name:${id}`), type.kind satisfies ItemKind, type.isDebt];
    const saved = isNew
      ? await client.query(
          "INSERT INTO manual_items (item_id, owner, name_enc, kind, is_debt) VALUES ($1, $2, $3, $4, $5)",
          values,
        )
      : await client.query(
          "UPDATE manual_items SET owner = $2, name_enc = $3, kind = $4, is_debt = $5 WHERE item_id = $1",
          values,
        );
    if (!saved.rowCount) {
      await client.query("ROLLBACK");
      return failed("That item no longer exists. Reload the page.");
    }
    // Saved under today's date, so earlier values stay in the history
    await client.query(
      `INSERT INTO manual_values (item_id, as_of, value_enc) VALUES ($1, $2, $3)
       ON CONFLICT (item_id, as_of) DO UPDATE SET value_enc = excluded.value_enc`,
      [id, date, encrypt(cents, `manual_values.value:${id}:${date}`)],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return done(isNew ? `${name} added` : `${name} saved`);
}

export async function setArchived(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const archive = text(form, "archive") === "yes";
  await pool().query(
    "UPDATE manual_items SET archived_at = CASE WHEN $2 THEN now() END WHERE item_id = $1",
    [text(form, "id"), archive],
  );
  return done(archive ? "Archived" : "Restored");
}

/** Budgets are set for both of you or one person, and only for spending. */
export async function saveBudget(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const category = text(form, "category");
  const cents = parseMoney(text(form, "amount"));
  const owner = await ownerOrNull(text(form, "owner"));
  if (owner === undefined) return failed("Choose who it's for.");
  if (!cents) return failed("Enter a monthly amount above zero, such as 400.");
  const known = await pool().query(
    "SELECT 1 FROM categories WHERE category = $1 AND kind IN ('expense', 'by_sign')", [category],
  );
  if (!known.rowCount) return failed("Choose a category.");
  const id = JSON.stringify([owner, category]);
  await pool().query(
    `INSERT INTO budgets (budget_id, owner, category, amount_enc) VALUES ($1, $2, $3, $4)
     ON CONFLICT (budget_id) DO UPDATE SET amount_enc = excluded.amount_enc`,
    [id, owner, category, encrypt(cents, `budgets.amount:${id}`)],
  );
  return done(`${category} budget saved`);
}

export async function removeBudget(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  await pool().query("DELETE FROM budgets WHERE budget_id = $1", [text(form, "id")]);
  return done("Budget removed");
}

export async function saveBill(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const existing = text(form, "id");
  const id = existing || randomUUID();
  const name = text(form, "name");
  const cents = parseMoney(text(form, "amount"));
  const due = Number(text(form, "day"));
  const owner = await ownerOrNull(text(form, "owner"));
  if (!name || name.length > 80) return failed("Enter a name of up to 80 characters.");
  if (!cents) return failed("Enter an amount above zero, such as 45.50.");
  if (!Number.isInteger(due) || due < 1 || due > 31) return failed("Enter the day of the month it's due, from 1 to 31.");
  if (owner === undefined) return failed("Choose who pays it.");
  const values = [
    id, owner, encrypt(name, `manual_bills.name:${id}`), encrypt(cents, `manual_bills.amount:${id}`),
    due, text(form, "subscription") === "yes",
  ];
  const saved = await pool().query(
    existing
      ? `UPDATE manual_bills SET owner = $2, name_enc = $3, amount_enc = $4, due_day = $5, subscription = $6
         WHERE bill_id = $1`
      : `INSERT INTO manual_bills (bill_id, owner, name_enc, amount_enc, due_day, subscription)
         VALUES ($1, $2, $3, $4, $5, $6)`,
    values,
  );
  if (!saved.rowCount) return failed("That bill no longer exists. Reload the page.");
  return done(existing ? `${name} saved` : `${name} added`);
}

export async function removeBill(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  await pool().query("DELETE FROM manual_bills WHERE bill_id = $1", [text(form, "id")]);
  return done("Bill removed");
}

/** Hide a charge that was wrongly taken for a bill, or bring it back. */
export async function setNotBill(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const hide = text(form, "hide") === "yes";
  await pool().query("UPDATE transactions SET not_a_bill = $2 WHERE transaction_id = $1", [text(form, "id"), hide]);
  return done(hide ? "Hidden" : "Restored");
}

const KINDS = ["checking", "savings", "credit card", "investment", "loan"];

export async function saveAccount(_: Result | null, form: FormData): Promise<Result> {
  await requireUser();
  if (isDemo()) return failed(DEMO);
  const kind = text(form, "kind");
  if (!KINDS.includes(kind)) return failed("Choose an account type.");
  await pool().query(
    "UPDATE accounts SET kind = $2, active = $3, needs_review = FALSE WHERE account_id = $1",
    [text(form, "id"), kind, text(form, "active") === "yes"],
  );
  return done("Account saved");
}

export async function signOut() {
  await auth().api.signOut({ headers: await headers() });
  redirect("/sign-in");
}
