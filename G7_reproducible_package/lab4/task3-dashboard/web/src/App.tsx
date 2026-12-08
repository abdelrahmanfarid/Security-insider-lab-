import { useMemo, useState } from "react";
import { useCaptures, useOverview, useXdp } from "./api";
import { clock, lastWindow } from "./format";
import { useTheme } from "./theme";
import { AlertsFeed } from "./components/AlertsFeed";
import { BlocklistPanel } from "./components/BlocklistPanel";
import { ClientsPanel } from "./components/ClientsPanel";
import { FlowsTable } from "./components/FlowsTable";
import { Header } from "./components/Header";
import { Pipeline } from "./components/Pipeline";
import { ReplayPanel } from "./components/ReplayPanel";
import { StackedColumns } from "./components/StackedColumns";
import { StatTiles } from "./components/StatTiles";

const WINDOWS = [
  { label: "Last 2 min", s: 120 },
  { label: "Last 5 min", s: 300 },
  { label: "Last 15 min", s: 900 },
  { label: "Whole run", s: null },
] as const;

export default function App() {
  const [theme, setTheme] = useTheme();
  const [windowIdx, setWindowIdx] = useState(1);
  const windowS = WINDOWS[windowIdx]!.s;

  const overview = useOverview();
  const xdp = useXdp();
  const captures = useCaptures();

  const xdpData = useMemo(
    () =>
      lastWindow(xdp.data ?? [], (p) => p.time, windowS).map((p) => ({
        label: clock(p.time),
        a: p.passed,
        b: p.droppedBlocklist + p.droppedRateLimit,
        detail: `${p.intervalS} s interval · ${p.droppedBlocklist} blocklist, ${p.droppedRateLimit} rate limit`,
      })),
    [xdp.data, windowS],
  );
  const captureData = useMemo(
    () =>
      lastWindow(captures.data ?? [], (c) => c.time, windowS).map((c) => ({
        label: clock(c.time),
        a: c.benign,
        b: c.ddos,
        detail: `${c.file} · processed in ${c.processingS} s`,
      })),
    [captures.data, windowS],
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-5">
      <Header live={overview.data?.live} theme={theme} onTheme={setTheme} />

      {overview.isError && (
        <p role="alert" className="rounded-lg border border-line bg-surface p-3 text-sm">
          Cannot reach the dashboard API: {overview.error.message}
        </p>
      )}

      {overview.data && (
        <>
          <Pipeline data={overview.data} />
          <StatTiles data={overview.data} />
        </>
      )}

      {/* one filter row; it scopes both charts below */}
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Time window">
        {WINDOWS.map((w, i) => (
          <button
            key={w.label}
            type="button"
            role="radio"
            aria-checked={i === windowIdx}
            onClick={() => setWindowIdx(i)}
            className={`rounded-lg px-3 py-1 text-xs ${
              i === windowIdx ? "bg-ink font-medium text-surface" : "text-ink-2 hover:bg-surface"
            }`}
          >
            {w.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <StackedColumns
          title="Packets at the XDP hook"
          subtitle="Per 5 s stats interval: passed to the network stack vs dropped in the kernel"
          data={xdpData}
          names={["Passed", "Dropped"]}
          theme={theme}
          empty="No XDP statistics yet."
        />
        <StackedColumns
          title="Flows per capture file"
          subtitle="Live flows from each 15 s capture, by classifier prediction"
          data={captureData}
          names={["BENIGN", "DDoS"]}
          theme={theme}
          empty="No capture classified yet."
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <FlowsTable />
        <div className="space-y-5">
          <BlocklistPanel allow={overview.data?.stages.filter.allow ?? []} live={overview.data?.live ?? false} />
          <ReplayPanel live={overview.data?.live ?? false} />
          <ClientsPanel />
          <AlertsFeed />
        </div>
      </div>

      <footer className="pb-4 text-center text-xs text-ink-2">
        Data from the Task 2 results folder · refreshes every 3 s
      </footer>
    </div>
  );
}
