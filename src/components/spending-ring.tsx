import { dollars } from "@/lib/format";
import type { CategoryTotal } from "@/lib/finance";

const REST = "Everything else";

/** The color class for a category. Anything outside the main few is gray. */
export const colorOf = (category: string, main: string[]) => {
  const index = main.indexOf(category);
  return index < 0 ? "c-rest" : `c-${index}`;
};

/** A month's spending as a ring. The amounts are always listed next to it. */
export function SpendingRing({ rows, main, total, caption }: {
  rows: CategoryTotal[]; main: string[]; total: number; caption: string;
}) {
  const amount = (category: string) => Math.max(rows.find((r) => r.category === category)?.cents ?? 0, 0);
  const rest = rows.filter((r) => !main.includes(r.category)).reduce((sum, r) => sum + Math.max(r.cents, 0), 0);
  // Kept in color order, so neighboring slices are always easy to tell apart
  const slices = [...main.map((name) => ({ name, cents: amount(name) })), { name: REST, cents: rest }].filter((s) => s.cents > 0);
  const sum = slices.reduce((all, s) => all + s.cents, 0) || 1;
  const gap = slices.length > 1 ? 0.7 : 0;
  let start = 0;
  return (
    <div className="ring">
      <svg viewBox="0 0 42 42" role="img" aria-label={`Spending: ${slices.map((s) => `${s.name} ${dollars(s.cents)}`).join(", ")}`}>
        <circle cx="21" cy="21" r="15.915" className="track" />
        {slices.map((s) => {
          const share = (s.cents / sum) * 100;
          const slice = (
            <circle
              key={s.name} cx="21" cy="21" r="15.915" className={colorOf(s.name, main)}
              strokeDasharray={`${Math.max(share - gap, 0.4)} ${100 - Math.max(share - gap, 0.4)}`} strokeDashoffset={25 - start}
            ><title>{`${s.name}: ${dollars(s.cents)}`}</title></circle>
          );
          start += share;
          return slice;
        })}
      </svg>
      <p><strong>{dollars(total)}</strong><span>{caption}</span></p>
    </div>
  );
}
