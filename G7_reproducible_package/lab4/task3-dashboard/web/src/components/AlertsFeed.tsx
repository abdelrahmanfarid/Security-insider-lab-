import { useAlerts } from "../api";
import { clock } from "../format";
import { Card } from "./Card";

/** The classifier's DDoS alerts: the input of the filter agent. */
export function AlertsFeed() {
  const { data } = useAlerts();
  return (
    <Card title="DDoS alerts" subtitle="Flows the classifier labelled DDoS, newest first">
      {!data?.length ? (
        <p className="text-sm text-ink-2">No alerts.</p>
      ) : (
        <ul className="tabular max-h-56 space-y-1 overflow-auto text-xs">
          {data.map((a, i) => (
            <li key={i}>
              <span className="text-ink-2">{clock(a.time)}</span> <b>{a.srcIp}</b> → {a.dstIp}:{a.dstPort}{" "}
              <span className="text-ink-2">
                {a.protocol} · p={a.pDdos.toFixed(2)} · {a.source.startsWith("replay:") ? "replay test" : "live"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
