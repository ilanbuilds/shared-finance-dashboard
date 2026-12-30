"use client";
import { saveAccount, saveItem, setArchived, type Result } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { useSave } from "@/components/use-save";
import { ITEM_TYPES } from "@/lib/item-types";

function Message({ result }: { result: Result | null }) {
  return (
    <p role="status" className={result && !result.ok ? "problem" : "saved"}>{result?.message}</p>
  );
}

export function AccountForm({ id, kind, active }: { id: string; kind: string; active: boolean }) {
  const [result, form] = useSave(saveAccount);
  return (
    <form {...form} className="fields">
      <input type="hidden" name="id" value={id} />
      <label>Type
        <select name="kind" defaultValue={kind} key={kind}>
          <option value="checking">Checking</option>
          <option value="savings">Savings</option>
          <option value="credit card">Credit card</option>
          <option value="investment">Investment or retirement</option>
          <option value="loan">Loan</option>
        </select>
      </label>
      <label>
        <input type="checkbox" name="active" value="yes" defaultChecked={active} key={String(active)} />
        Count in net worth and keep updating
      </label>
      <SubmitButton>Save account</SubmitButton>
      <Message result={result} />
    </form>
  );
}

export function ItemForm({ owners, item }: {
  owners: string[];
  item?: { id: string; name: string; owner: string; type: string; cents: number };
}) {
  const [result, form] = useSave(saveItem, !item);
  return (
    <form {...form} className="fields">
      {item && <input type="hidden" name="id" value={item.id} />}
      <label>Name <input name="name" required maxLength={80} defaultValue={item?.name} autoComplete="off" /></label>
      <label>Type
        <select name="type" defaultValue={item?.type ?? "vehicle"}>
          {ITEM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </label>
      <label>Value today, in dollars
        <input name="value" required inputMode="decimal" autoComplete="off" defaultValue={item && (item.cents / 100).toFixed(2)} />
      </label>
      <label>Belongs to
        <select name="owner" defaultValue={item?.owner ?? ""}>
          <option value="">Both of us</option>
          {owners.map((o) => <option key={o}>{o}</option>)}
        </select>
      </label>
      <SubmitButton>{item ? "Save changes" : "Add"}</SubmitButton>
      <Message result={result} />
    </form>
  );
}

export function ArchiveButton({ id, archive }: { id: string; archive: boolean }) {
  const [, form] = useSave(setArchived);
  return (
    <form {...form}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="archive" value={archive ? "yes" : "no"} />
      <SubmitButton quiet>{archive ? "Archive" : "Restore"}</SubmitButton>
    </form>
  );
}
