"use client";
import { useActionState, useMemo, useState } from "react";
import { saveCategory, type Result } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { day, dollarsAndCents, monthName } from "@/lib/format";

export interface Row {
  id: string;
  date: string;
  cents: number;
  description: string;
  category: string;
  account: string;
  transfer: boolean;
  internal: boolean;
  unclear: boolean;
  fixed: boolean;
  merchantFixed: boolean;
}

const PAGE = 60;

/**
 * Searching happens in the browser, so what you type never appears in a web
 * address or a server log.
 */
export function TransactionList({ rows, categories, start }: {
  rows: Row[];
  categories: string[];
  start: { month: string; category: string; show: string };
}) {
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState(start.month);
  const [category, setCategory] = useState(start.category);
  const [account, setAccount] = useState("");
  const [show, setShow] = useState(start.show);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState("");

  const months = useMemo(() => [...new Set(rows.map((r) => r.date.slice(0, 7)))], [rows]);
  const accounts = useMemo(() => [...new Set(rows.map((r) => r.account))].sort(), [rows]);
  const words = search.trim().toLowerCase();
  const found = rows.filter((r) =>
    (!words || r.description.toLowerCase().includes(words)) &&
    (!month || r.date.startsWith(month)) &&
    (!category || r.category === category) &&
    (!account || r.account === account) &&
    (show !== "unclear" || r.unclear) &&
    (show !== "uncategorized" || (r.category === "Uncategorized" && !r.internal)),
  );
  const filtered = words || month || category || account || show;

  const clear = () => {
    setSearch(""); setMonth(""); setCategory(""); setAccount(""); setShow("");
  };

  return (
    <>
      <div className="filters" role="search">
        <label className="search">Search
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
        </label>
        <label>Month
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </label>
        <label>Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Account
          <select value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">All accounts</option>
            {accounts.map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
        <label>Show
          <select value={show} onChange={(e) => setShow(e.target.value)}>
            <option value="">Everything</option>
            <option value="unclear">Possible transfers</option>
            <option value="uncategorized">No category</option>
          </select>
        </label>
      </div>
      <div className="count">
        <p className="muted" role="status">
          {found.length} {found.length === 1 ? "transaction" : "transactions"}
          {saved && <strong className="saved"> {saved}</strong>}
        </p>
        {filtered ? <button className="quiet" onClick={clear}>Clear filters</button> : null}
      </div>
      {show === "unclear" && (
        <p className="note">
          These match in amount and date, but only one side looks like a transfer. If it was your own
          money moving, choose Between Our Accounts for both sides. If not, choose what it was for.
        </p>
      )}

      <div className="row-head" aria-hidden="true">
        <span>Date</span><span>Description</span><span>Category</span><span>Account</span><span className="number">Amount</span>
      </div>
      <ul className="rows">
        {found.slice(0, limit).map((r) => (
          <li key={r.id}>
            <button
              className="row" aria-expanded={open === r.id}
              onClick={() => { setOpen(open === r.id ? null : r.id); setSaved(""); }}
            >
              <span className="what">{r.description}</span>
              <span className={r.cents > 0 && !r.transfer ? "amount number saved" : "amount number"}>
                {r.cents > 0 && "+"}{dollarsAndCents(r.cents)}
              </span>
              <span className="where"><span className="date">{day(r.date)}</span> <span className="place">{r.account}</span></span>
              <span className="kind">
                {r.internal ? "Between your accounts" : r.category}{r.unclear && ", check this"}
              </span>
            </button>
            {open === r.id && (
              <Editor row={r} categories={categories} onSaved={(message) => { setSaved(message); setOpen(null); }} />
            )}
          </li>
        ))}
      </ul>
      {found.length === 0 && <p>No transactions match. Try clearing a filter.</p>}
      {found.length > limit && (
        <button className="quiet" onClick={() => setLimit(limit + PAGE)}>Show more</button>
      )}
    </>
  );
}

function Editor({ row, categories, onSaved }: {
  row: Row; categories: string[]; onSaved: (message: string) => void;
}) {
  const run = async (previous: Result | null, form: FormData) => {
    const result = await saveCategory(previous, form);
    if (result.ok) onSaved(result.message);
    return result;
  };
  const [result, save] = useActionState(run, null);
  return (
    <div className="editor">
      <form action={save}>
        <input type="hidden" name="id" value={row.id} />
        <label>Category
          <select name="category" defaultValue={row.internal ? "Between Our Accounts" : row.category}>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>Use it for</legend>
          <label><input type="radio" name="scope" value="one" defaultChecked /> Only this transaction</label>
          <label><input type="radio" name="scope" value="merchant" /> This merchant, past and future</label>
        </fieldset>
        <SubmitButton>Save category</SubmitButton>
      </form>
      {(row.fixed || row.merchantFixed) && (
        <form action={save}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="scope" value={row.fixed ? "one" : "merchant"} />
          <SubmitButton quiet>
            {row.fixed ? "Undo my change to this transaction" : "Undo my change to this merchant"}
          </SubmitButton>
        </form>
      )}
      {result && !result.ok && <p className="problem" role="alert">{result.message}</p>}
    </div>
  );
}
