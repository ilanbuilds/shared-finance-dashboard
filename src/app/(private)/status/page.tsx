import type { Metadata } from "next";
import { loadHealth } from "@/lib/data";
import { day } from "@/lib/format";
import { PROBLEMS, SERVICES } from "@/lib/problem-list";

export const metadata: Metadata = { title: "Service status" };

const RESULT = { running: "Running", success: "Worked", partial: "Partly worked", failed: "Failed" };

export default async function Status() {
  const { problems, runs } = await loadHealth();
  return (
    <>
      <section className="panel">
      <div className="panel-head"><h1>Service status</h1></div>
      <ul className="accounts">
        {SERVICES.map((service) => {
          const current = problems.map((code) => PROBLEMS[code]).filter((p) => p?.service === service);
          return (
            <li key={service}>
              <strong>{service}</strong>
              {current.length === 0 && <p className="state">Working</p>}
              {current.map((p) => (
                <div key={p!.cause}>
                  <p className={p!.urgent ? "state problem" : "state minor"}>{p!.cause}</p>
                  <p>{p!.fix}</p>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      </section>
      <section className="panel">
        <h2>Recent updates</h2>
        {runs.length === 0 ? <p>The weekly update hasn't run yet.</p> : (
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th><th scope="col">Result</th>
                <th scope="col" className="number">New transactions</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>{day(r.date)}</td>
                  <td>
                    {RESULT[r.status]}
                    {r.problems.map((code) => <p key={code} className="muted small">{PROBLEMS[code]?.cause}</p>)}
                  </td>
                  <td className="number">{r.added}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
