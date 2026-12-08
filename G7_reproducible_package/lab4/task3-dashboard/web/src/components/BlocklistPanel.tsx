import { ShieldBan, ShieldOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useBlock, useBlocklist, useUnblock } from "../api";
import { clock, fmtFull } from "../format";
import { ActionMessage, NotRunningNote } from "./ActionMessage";
import { Card } from "./Card";
import { StatusBadge } from "./StatusBadge";

/**
 * Blocked sources (from the XDP map), operator block/unblock, and the history.
 * The controls are only enabled while the cycle runs (`live`): the filter agent
 * carries the actions out, and the API refuses them otherwise.
 */
export function BlocklistPanel({ allow, live }: { allow: string[]; live: boolean }) {
  const { data } = useBlocklist();
  const block = useBlock();
  const unblock = useUnblock();
  const [ip, setIp] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    block.mutate(ip.trim(), { onSuccess: () => setIp("") });
  };

  return (
    <Card
      title="XDP blocklist"
      subtitle={allow.length ? `Never blocked: ${allow.join(", ")}` : "Sources whose packets the kernel drops"}
    >
      {data?.blocked.length ? (
        <ul className="divide-y divide-hairline">
          {data.blocked.map((b) => (
            <li key={b.ip} className="flex items-center justify-between gap-2 py-2 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge kind="blocked" label={b.ip} />
                </div>
                <p className="tabular mt-0.5 text-xs text-ink-2">
                  {fmtFull(b.hits)} packets dropped · {b.ddosFlows} DDoS flows · by {b.by} at {clock(b.since)}
                </p>
              </div>
              <button
                type="button"
                disabled={!live || unblock.isPending}
                onClick={() => unblock.mutate(b.ip)}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs hover:bg-page disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldOff size={14} aria-hidden /> Unblock
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-ink-2">No source is blocked.</p>
      )}

      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input
          value={ip}
          onChange={(e) => setIp(e.target.value)}
          placeholder="10.89.60.30"
          aria-label="IP address to block"
          className="tabular w-full rounded-lg border border-line bg-surface px-2 py-1 text-sm"
        />
        <button
          type="submit"
          disabled={!live || !ip.trim() || block.isPending}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-ink px-3 py-1 text-sm text-surface disabled:opacity-40"
        >
          <ShieldBan size={14} aria-hidden /> Block
        </button>
      </form>
      {live ? (
        <ActionMessage error={block.error ?? unblock.error} success={block.data?.message ?? unblock.data?.message} />
      ) : (
        <NotRunningNote />
      )}

      {data && data.events.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-ink-2">History ({data.events.length})</summary>
          <ul className="mt-2 space-y-1">
            {data.events.map((e, i) => (
              <li key={i} className="tabular">
                <span className="text-ink-2">{clock(e.time)}</span> {e.action} <b>{e.srcIp}</b>{" "}
                <span className="text-ink-2">
                  by {e.by}
                  {e.action === "block" && e.by === "agent" ? ` after ${e.ddosFlows} DDoS flows` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
