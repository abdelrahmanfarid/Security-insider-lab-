import type { Overview } from "../../../shared/types";
import { fmt, fmtFull } from "../format";

function Tile({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-xs text-ink-2">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{typeof value === "number" ? fmt(value) : value}</p>
      {note && <p className="mt-0.5 text-xs text-ink-2">{note}</p>}
    </div>
  );
}

/** One hero number (live flows classified) and the supporting tiles. */
export function StatTiles({ data }: { data: Overview }) {
  const c = data.stages.classifier;
  const x = data.xdp;
  const benignShare = c.flows ? ((c.benign / c.flows) * 100).toFixed(1) : "–";
  return (
    <div className="grid gap-3 md:grid-cols-[1.4fr_repeat(3,1fr)] lg:grid-cols-[1.4fr_repeat(5,1fr)]">
      <div className="rounded-xl border border-line bg-surface p-4 md:row-span-2 lg:row-span-1">
        <p className="text-xs text-ink-2">Live flows classified</p>
        <p className="mt-1 text-5xl font-semibold">{fmt(c.flows)}</p>
        <p className="mt-1 text-xs text-ink-2">
          {benignShare}% BENIGN · {fmtFull(c.ddos)} DDoS
        </p>
      </div>
      <Tile label="BENIGN flows" value={c.benign} />
      <Tile label="DDoS flows (live)" value={c.ddos} />
      <Tile label="Replayed test records" value={c.replayed} note="CICIDS2017 DDoS flows" />
      <Tile label="Packets passed by XDP" value={x ? x.passed : "–"} />
      <Tile
        label="Packets dropped by XDP"
        value={x ? x.droppedBlocklist + x.droppedRateLimit : "–"}
        note={x ? `${fmtFull(x.droppedBlocklist)} blocklist · ${fmtFull(x.droppedRateLimit)} rate limit` : undefined}
      />
    </div>
  );
}
