import { dollars } from "@/lib/format";
import type { BudgetStatus } from "@/lib/plans";

const left = (cents: number) => (cents < 0 ? `${dollars(-cents)} over` : `${dollars(cents)} left`);

/** One budget as a bar. `through` is how much of the month has passed, 0 to 1. */
export function BudgetBar({ budget: b, name, through }: {
  budget: Pick<BudgetStatus, "category" | "cents" | "spent" | "left" | "state">; name?: React.ReactNode; through?: number;
}) {
  return (
    <div className={`budget ${b.state}`}>
      <span className="what">{name ?? b.category}</span>
      <span className="number">{dollars(b.spent)} <span className="muted">of {dollars(b.cents)}</span></span>
      <div className="track" aria-hidden="true">
        <i style={{ width: `${Math.min(b.spent / b.cents, 1) * 100}%` }} />
        {through !== undefined && <b style={{ left: `${through * 100}%` }} />}
      </div>
      <span className={b.state === "over" ? "problem small" : "muted small"}>{left(b.left)}</span>
    </div>
  );
}
