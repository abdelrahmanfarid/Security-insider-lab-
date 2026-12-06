import { useClients } from "../api";
import { Card } from "./Card";
import { StatusBadge } from "./StatusBadge";

/** The normal-traffic generators: do their requests still get through? */
export function ClientsPanel() {
  const { data } = useClients();
  return (
    <Card title="Normal traffic" subtitle="Requests of the client containers (HTTP and ping)">
      {!data?.length && <p className="text-sm text-ink-2">No client logs yet.</p>}
      <ul className="space-y-3">
        {data?.map((c) => (
          <li key={c.name}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">rt-{c.name}</span>
              {c.last && (
                <StatusBadge
                  kind={c.last.ok ? "live" : "blocked"}
                  label={c.last.ok ? "Getting through" : "Requests failing"}
                />
              )}
            </div>
            <p className="tabular text-xs text-ink-2">
              {c.ok} ok · {c.failed} failed
              {c.last && ` · last: ${c.last.time} ${c.last.kind} ${c.last.ok ? "ok" : "FAILED"}`}
            </p>
            {/* last 15 requests, oldest left; failures marked by shape, not colour alone */}
            <div className="mt-1 flex gap-0.5" aria-label={`last ${c.recent.length} requests`}>
              {[...c.recent].reverse().map((r, i) => (
                <span
                  key={i}
                  title={`${r.time} ${r.kind} ${r.ok ? "ok" : "FAILED"}`}
                  className={`inline-block h-3 w-2 rounded-sm ${r.ok ? "bg-good" : "border border-critical"}`}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
