import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { useFlows, type FlowQuery } from "../api";
import { clock, fmtFull } from "../format";
import { Card } from "./Card";
import { Prediction } from "./Prediction";

const select = "rounded-lg border border-line bg-surface px-2 py-1 text-xs";

/** Every classified flow (newest first), filterable by prediction, scope and IP. */
export function FlowsTable() {
  const [filter, setFilter] = useState<FlowQuery>({ prediction: "", scope: "all", q: "" });
  const query = useDeferredValue(filter);
  const { data, isPlaceholderData } = useFlows(query);

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative">
        <Search size={13} className="absolute top-1/2 left-2 -translate-y-1/2 text-ink-2" aria-hidden />
        <input
          value={filter.q}
          onChange={(e) => setFilter({ ...filter, q: e.target.value })}
          placeholder="Filter by IP"
          aria-label="Filter by IP"
          className={`${select} w-32 pl-6`}
        />
      </label>
      <select
        aria-label="Prediction"
        className={select}
        value={filter.prediction}
        onChange={(e) => setFilter({ ...filter, prediction: e.target.value as FlowQuery["prediction"] })}
      >
        <option value="">All predictions</option>
        <option value="BENIGN">BENIGN</option>
        <option value="DDoS">DDoS</option>
      </select>
      <select
        aria-label="Source"
        className={select}
        value={filter.scope}
        onChange={(e) => setFilter({ ...filter, scope: e.target.value as FlowQuery["scope"] })}
      >
        <option value="all">Live + replayed</option>
        <option value="live">Live captures</option>
        <option value="replay">Replayed records</option>
      </select>
    </div>
  );

  return (
    <Card
      title="Classified flows"
      subtitle={data ? `${fmtFull(data.total)} flows match · newest 500 shown` : "loading"}
      actions={controls}
      className="flex h-full flex-col"
    >
      {/* fills the card's height (set by the side column) and scrolls inside it */}
      <div className={`relative min-h-[26rem] flex-1 ${isPlaceholderData ? "opacity-60" : ""}`}>
      <div className="absolute inset-0 overflow-auto">
        <table className="tabular w-full text-xs">
          <thead className="sticky top-0 bg-surface text-left text-ink-2">
            <tr>
              <th className="py-1.5 font-medium">Time</th>
              <th className="py-1.5 font-medium">Source</th>
              <th className="py-1.5 font-medium">Destination</th>
              <th className="py-1.5 font-medium">Proto</th>
              <th className="py-1.5 font-medium">Prediction</th>
              <th className="py-1.5 text-right font-medium">p(DDoS)</th>
              <th className="py-1.5 pl-3 font-medium">From</th>
            </tr>
          </thead>
          <tbody>
            {data?.flows.map((f, i) => (
              <tr key={`${f.time}-${f.srcIp}-${f.srcPort}-${f.dstPort}-${i}`} className="border-t border-hairline">
                <td className="py-1.5">{clock(f.time)}</td>
                <td className="py-1.5">
                  {f.srcIp}:{f.srcPort}
                </td>
                <td className="py-1.5">
                  {f.dstIp}:{f.dstPort}
                </td>
                <td className="py-1.5">{f.protocol}</td>
                <td className="py-1.5">
                  <Prediction value={f.prediction} />
                </td>
                <td className="py-1.5 text-right">{f.pDdos.toFixed(2)}</td>
                <td className="max-w-40 truncate py-1.5 pl-3 text-ink-2" title={f.source}>
                  {f.source.startsWith("replay:") ? "replay test" : f.source}
                </td>
              </tr>
            ))}
            {data && data.flows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-ink-2">
                  No flows match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </div>
    </Card>
  );
}
