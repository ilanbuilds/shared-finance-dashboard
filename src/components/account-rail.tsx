import Link from "next/link";
import type { AccountGroup } from "@/lib/groups";
import { ago, dollars } from "@/lib/format";
import { withView } from "@/lib/links";

/** Every account in groups that open and close, with net worth at the bottom. */
export function AccountRail({ groups, total, today, owner }: {
  groups: AccountGroup[]; total: number; today: string; owner: string | null;
}) {
  return (
    <section className="panel rail" aria-labelledby="rail-title">
      <div className="panel-head">
        <h2 id="rail-title">Accounts</h2>
        <Link href={withView("/accounts", owner)}>Manage</Link>
      </div>
      {groups.map((g) => (
        <details key={g.title} open>
          <summary><span>{g.title}</span><span className="number">{dollars(g.total)}</span></summary>
          <ul>
            {g.lines.map((l) => (
              <li key={l.id}>
                <span className="name">{l.name}</span>
                <span className="number">{l.cents === null ? "No balance yet" : dollars(l.cents)}</span>
                <span className="muted">{l.detail}</span>
                <span className={l.problem ? "problem when" : "muted when"}>
                  {l.problem ? "Out of date" : l.date && ago(l.date, today)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <p className="rail-total"><span>Net worth</span><span className="number">{dollars(total)}</span></p>
      <p className="rail-foot"><Link href={withView("/status", owner)}>Service status</Link></p>
    </section>
  );
}
