"use client";
import { useState } from "react";
import { removeBill, removeBudget, saveBill, saveBudget, setNotBill, type Result } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { useSave } from "@/components/use-save";
import { dollars } from "@/lib/format";

function Message({ result }: { result: Result | null }) {
  return <p role="status" className={result && !result.ok ? "problem" : "saved"}>{result?.message}</p>;
}

export function BudgetForm({ owner, category, cents }: { owner: string | null; category: string; cents: number }) {
  const [result, form] = useSave(saveBudget);
  return (
    <form {...form} className="fields">
      <input type="hidden" name="owner" value={owner ?? ""} />
      <input type="hidden" name="category" value={category} />
      <label>Monthly limit, in dollars
        <input name="amount" required inputMode="decimal" autoComplete="off" defaultValue={cents / 100} key={cents} />
      </label>
      <SubmitButton>Save budget</SubmitButton>
      <Message result={result} />
    </form>
  );
}

/** Pick a category and its usual monthly spending is filled in. */
export function NewBudget({ owner, choices }: { owner: string | null; choices: { category: string; usual: number }[] }) {
  const [result, form] = useSave(saveBudget);
  const [picked, setPicked] = useState("");
  // After a save, that category is gone from the choices
  const choice = choices.find((c) => c.category === picked) ?? choices[0];
  if (!choice) return <p className="muted">Every category has a budget.</p>;
  // Rounded up to the next $10, so an ordinary month fits
  const suggested = choice.usual ? Math.ceil(choice.usual / 1000) * 10 : "";
  return (
    <form {...form} className="fields">
      <input type="hidden" name="owner" value={owner ?? ""} />
      <label>Category
        <select name="category" value={choice.category} onChange={(e) => setPicked(e.target.value)}>
          {choices.map((c) => <option key={c.category}>{c.category}</option>)}
        </select>
      </label>
      <label>Monthly limit, in dollars
        <input name="amount" required inputMode="decimal" autoComplete="off" defaultValue={suggested} key={choice.category} />
      </label>
      {choice.usual > 0 && <p className="muted small">You usually spend about {dollars(choice.usual)} a month on this.</p>}
      <SubmitButton>Add budget</SubmitButton>
      <Message result={result} />
    </form>
  );
}

export function BillForm({ owners, bill }: {
  owners: string[];
  bill?: { id: string; name: string; cents: number; day: number; owner: string; subscription: boolean };
}) {
  const [result, form] = useSave(saveBill, !bill);
  return (
    <form {...form} className="fields">
      {bill && <input type="hidden" name="id" value={bill.id} />}
      <label>Name <input name="name" required maxLength={80} autoComplete="off" defaultValue={bill?.name} /></label>
      <label>Amount each month, in dollars
        <input name="amount" required inputMode="decimal" autoComplete="off" defaultValue={bill && (bill.cents / 100).toFixed(2)} />
      </label>
      <label>Day of the month it's due
        <input name="day" required type="number" min={1} max={31} defaultValue={bill?.day} />
      </label>
      <label>Paid by
        <select name="owner" defaultValue={bill?.owner ?? ""}>
          <option value="">Both of us</option>
          {owners.map((o) => <option key={o}>{o}</option>)}
        </select>
      </label>
      <label>
        <input type="checkbox" name="subscription" value="yes" defaultChecked={bill?.subscription} /> This is a subscription
      </label>
      <SubmitButton>{bill ? "Save changes" : "Add bill"}</SubmitButton>
      <Message result={result} />
    </form>
  );
}

function OneButton({ action, fields, children }: {
  action: (_: Result | null, form: FormData) => Promise<Result>; fields: Record<string, string>; children: React.ReactNode;
}) {
  const [, form] = useSave(action);
  return (
    <form {...form}>
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <SubmitButton quiet>{children}</SubmitButton>
    </form>
  );
}
export const RemoveBudget = ({ id }: { id: string }) => <OneButton action={removeBudget} fields={{ id }}>Remove budget</OneButton>;
export const RemoveBill = ({ id }: { id: string }) => <OneButton action={removeBill} fields={{ id }}>Remove bill</OneButton>;
export const HideBill = ({ id, hide }: { id: string; hide: boolean }) => (
  <OneButton action={setNotBill} fields={{ id, hide: hide ? "yes" : "no" }}>{hide ? "This isn't a bill" : "Restore"}</OneButton>
);
