"use client";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { day, dollars, monthName, shortDollars, shortMonth } from "@/lib/format";

interface Point { date: string; cents: number }

const tick = { fill: "var(--muted)", fontSize: 12 };

function Tip({ active, payload, label }: {
  active?: boolean; payload?: readonly { value?: unknown }[]; label?: string | number;
}) {
  if (!active || !payload?.length) return null;
  const date = String(label);
  return (
    <div className="tip">
      <strong>{dollars(Number(payload[0]!.value))}</strong>
      <span>{date.length === 7 ? monthName(date) : day(date)}</span>
    </div>
  );
}

/** The same numbers as text, for screen readers or anyone who prefers them. */
function AsTable({ points, label }: { points: Point[]; label: string }) {
  return (
    <details className="as-table">
      <summary>Show as a table</summary>
      <table>
        <thead><tr><th scope="col">Date</th><th scope="col" className="number">{label}</th></tr></thead>
        <tbody>
          {points.toReversed().map((p) => (
            <tr key={p.date}>
              <td>{p.date.length === 7 ? monthName(p.date) : day(p.date)}</td>
              <td className="number">{dollars(p.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function History({ points }: { points: Point[] }) {
  return (
    <figure>
      <div className="chart" role="img" aria-label="Net worth over time">
        <ResponsiveContainer>
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={shortMonth} minTickGap={48} tick={tick} tickLine={false} axisLine={{ stroke: "var(--axis)" }} />
            <YAxis
              tickFormatter={shortDollars} tick={tick} tickLine={false} axisLine={false} width={56}
              domain={["auto", "auto"]} tickCount={4}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: "var(--axis)" }} />
            {/* No shading underneath, because the axis doesn't start at zero */}
            <Line
              dataKey="cents" type="linear" stroke="var(--green)" strokeWidth={2} dot={false}
              isAnimationActive={false}
              activeDot={{ r: 5, stroke: "var(--panel)", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <AsTable points={points} label="Net worth" />
    </figure>
  );
}

/** One column per month. Below-zero months turn red and hang under the line. */
export function Months({ points, label, selected }: { points: Point[]; label: string; selected?: string }) {
  return (
    <figure>
      <div className="chart" role="img" aria-label={`${label} by month`}>
        <ResponsiveContainer>
          <BarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={shortMonth} minTickGap={12} tick={tick} tickLine={false} axisLine={false} />
            <YAxis tickFormatter={shortDollars} tick={tick} tickLine={false} axisLine={false} width={56} tickCount={4} />
            <ReferenceLine y={0} stroke="var(--axis)" />
            <Tooltip content={<Tip />} cursor={{ fill: "var(--wash)" }} />
            <Bar dataKey="cents" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {points.map((p) => (
                <Cell
                  key={p.date}
                  fill={p.cents < 0 ? "var(--red)" : "var(--green)"}
                  fillOpacity={selected && p.date !== selected ? 0.4 : 1}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <AsTable points={points} label={label} />
    </figure>
  );
}
