import { ArrowRight, Brain, Filter, Radio, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import type { Overview, StageStatus } from "../../../shared/types";
import { ago, fmt } from "../format";
import { StatusBadge } from "./StatusBadge";

function Stage({
  icon,
  name,
  where,
  status,
  children,
}: {
  icon: ReactNode;
  name: string;
  where: string;
  status: StageStatus;
  children: ReactNode;
}) {
  return (
    <div className="flex-1 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {icon}
          {name}
        </div>
        <StatusBadge kind={status.live ? "live" : "idle"} />
      </div>
      <p className="mt-0.5 text-xs text-ink-2">{where}</p>
      <div className="mt-3 text-sm">{children}</div>
      <p className="mt-2 text-xs text-ink-2">Last activity {ago(status.ageS)}</p>
    </div>
  );
}

const Arrow = () => (
  <ArrowRight className="hidden shrink-0 self-center text-ink-2 lg:block" size={18} aria-hidden />
);

/** The four stages of the Task 2 cycle, with what each has done so far. */
export function Pipeline({ data }: { data: Overview }) {
  const { capture, flowmeter, classifier, filter } = data.stages;
  return (
    <div className="flex flex-col gap-3 lg:flex-row">
      <Stage icon={<Radio size={16} aria-hidden />} name="1 · Capture" where="tcpdump on rt-server eth0" status={capture}>
        <b>{fmt(capture.files)}</b> capture files (15 s each)
      </Stage>
      <Arrow />
      <Stage icon={<Workflow size={16} aria-hidden />} name="2 · Flowmeter" where="CICFlowMeter in rt-detector" status={flowmeter}>
        <b>{fmt(flowmeter.flowFiles)}</b> flow files
      </Stage>
      <Arrow />
      <Stage icon={<Brain size={16} aria-hidden />} name="3 · Classifier" where="Decision Tree, 20 features" status={classifier}>
        <b>{fmt(classifier.flows)}</b> live flows
        {classifier.meanProcessingS !== null && (
          <span className="text-ink-2"> · {classifier.meanProcessingS.toFixed(1)} s per file</span>
        )}
      </Stage>
      <Arrow />
      <Stage icon={<Filter size={16} aria-hidden />} name="4 · Filter" where="XDP blocklist on rt-server" status={filter}>
        <b>{fmt(filter.blocked)}</b> blocked
        {filter.threshold !== null && (
          <span className="text-ink-2">
            {" "}
            · at {filter.threshold} alerts, p ≥ {filter.minProb}
          </span>
        )}
      </Stage>
    </div>
  );
}
