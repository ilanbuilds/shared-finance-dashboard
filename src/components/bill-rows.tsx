import { dollarsAndCents, shortDay } from "@/lib/format";
import type { Bill } from "@/lib/plans";

export const billAmount = (b: Bill) => `${b.varies ? "About " : ""}${dollarsAndCents(b.cents)}`;

/** A short list of what's due next, for the Overview. */
export function BillRows({ bills }: { bills: Bill[] }) {
  return (
    <ul className="due">
      {bills.map((b) => (
        <li key={b.id}>
          <span className="muted">{shortDay(b.next)}</span>
          <span className="what">{b.name}</span>
          <span className="number">{billAmount(b)}</span>
        </li>
      ))}
    </ul>
  );
}
