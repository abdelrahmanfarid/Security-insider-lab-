import { Table2, BarChart3 } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { chartColors, type Theme } from "../theme";
import { fmt, fmtFull } from "../format";
import { Card } from "./Card";

export interface ColumnDatum {
  label: string; // x-axis category (time or file)
  a: number; // first series (bottom of the stack)
  b: number; // second series (top of the stack)
  detail?: string; // extra line in tooltip / table
}

/**
 * Two-series stacked column chart. Mark specs from the dataviz guide: columns at
 * most 24 px wide, 4 px rounded data-end, 2 px surface gap between segments,
 * hairline grid, an HTML legend, hover tooltip, and a table view of every value.
 */
export function StackedColumns({
  title,
  subtitle,
  data,
  names,
  theme,
  empty,
}: {
  title: string;
  subtitle: string;
  data: ColumnDatum[];
  names: [string, string];
  theme: Theme;
  empty: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const c = chartColors[theme];
  const total = (d: ColumnDatum) => d.a + d.b;

  const toggle = (
    <button
      type="button"
      onClick={() => setAsTable((v) => !v)}
      className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs text-ink-2 hover:text-ink"
    >
      {asTable ? <BarChart3 size={14} aria-hidden /> : <Table2 size={14} aria-hidden />}
      {asTable ? "Chart" : "Table"}
    </button>
  );

  const legend = (
    <div className="mb-2 flex gap-4 text-xs text-ink-2">
      {names.map((n, i) => (
        <span key={n} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: i === 0 ? c.series1 : c.series2 }} />
          {n}
        </span>
      ))}
    </div>
  );

  const renderTooltip = ({ active, payload }: TooltipContentProps<ValueType, NameType>) => {
    const d = payload?.[0]?.payload as ColumnDatum | undefined;
    if (!active || !d) return null;
    return (
      <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-sm">
        <p className="mb-1 text-ink-2">{d.label}</p>
        {[
          [names[1], d.b, c.series2],
          [names[0], d.a, c.series1],
        ].map(([n, v, color]) => (
          <p key={n as string} className="flex items-center gap-2">
            <span className="inline-block h-0.5 w-3" style={{ background: color as string }} />
            <b className="tabular">{fmtFull(v as number)}</b>
            <span className="text-ink-2">{n}</span>
          </p>
        ))}
        {d.detail && <p className="mt-1 text-ink-2">{d.detail}</p>}
      </div>
    );
  };

  return (
    <Card title={title} subtitle={subtitle} actions={toggle}>
      {data.length === 0 ? (
        <p className="py-16 text-center text-sm text-ink-2">{empty}</p>
      ) : asTable ? (
        <div className="max-h-64 overflow-auto">
          <table className="tabular w-full text-xs">
            <thead className="sticky top-0 bg-surface text-left text-ink-2">
              <tr>
                <th className="py-1 font-medium">Time</th>
                <th className="py-1 text-right font-medium">{names[0]}</th>
                <th className="py-1 text-right font-medium">{names[1]}</th>
                <th className="py-1 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.label} className="border-t border-hairline">
                  <td className="py-1">{d.label}</td>
                  <td className="py-1 text-right">{fmtFull(d.a)}</td>
                  <td className="py-1 text-right">{fmtFull(d.b)}</td>
                  <td className="py-1 text-right">{fmtFull(total(d))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend}
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: c.ink2, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: c.axis }}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: c.ink2, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  allowDecimals={false}
                  tickFormatter={fmt}
                />
                <Tooltip content={renderTooltip} cursor={{ fill: c.grid, opacity: 0.5 }} isAnimationActive={false} />
                <Bar
                  dataKey="a"
                  name={names[0]}
                  stackId="s"
                  fill={c.series1}
                  stroke={c.surface}
                  strokeWidth={2}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="b"
                  name={names[1]}
                  stackId="s"
                  fill={c.series2}
                  stroke={c.surface}
                  strokeWidth={2}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  );
}
