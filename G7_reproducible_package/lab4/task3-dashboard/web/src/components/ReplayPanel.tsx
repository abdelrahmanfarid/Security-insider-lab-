import { FlaskConical } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useReplay } from "../api";
import { ActionMessage, NotRunningNote } from "./ActionMessage";
import { Card } from "./Card";

/**
 * Detection -> filter test without an attack tool: replays real CICIDS2017
 * DDoS flow records with a lab IP as source. No packet is sent.
 */
export function ReplayPanel({ live }: { live: boolean }) {
  const replay = useReplay();
  const [ip, setIp] = useState("10.89.60.30");
  const [rows, setRows] = useState(20);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    replay.mutate({ ip: ip.trim(), rows });
  };

  return (
    <Card
      title="Detection → filter test"
      subtitle="Replays recorded CICIDS2017 DDoS flow records as if they came from this IP. No attack traffic is sent."
    >
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-ink-2">
          Source IP
          <input
            value={ip}
            onChange={(e) => setIp(e.target.value)}
            className="tabular mt-1 block w-32 rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink"
          />
        </label>
        <label className="text-xs text-ink-2">
          Records
          <input
            type="number"
            min={1}
            max={200}
            value={rows}
            onChange={(e) => setRows(Number(e.target.value))}
            className="tabular mt-1 block w-20 rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink"
          />
        </label>
        <button
          type="submit"
          disabled={!live || replay.isPending}
          className="inline-flex items-center gap-1 rounded-lg bg-ink px-3 py-1.5 text-sm text-surface disabled:opacity-40"
        >
          <FlaskConical size={14} aria-hidden /> Run test
        </button>
      </form>
      {live ? <ActionMessage error={replay.error} success={replay.data?.message} /> : <NotRunningNote />}
    </Card>
  );
}
