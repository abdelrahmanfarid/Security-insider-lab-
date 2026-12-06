import { CircleCheck, CircleDashed, ShieldBan } from "lucide-react";

/** Status always carries an icon and a word, never colour alone. */
export function StatusBadge({ kind, label }: { kind: "live" | "idle" | "blocked"; label?: string }) {
  if (kind === "live")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-good-text">
        <CircleCheck size={14} className="text-good" aria-hidden /> {label ?? "Live"}
      </span>
    );
  if (kind === "blocked")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink">
        <ShieldBan size={14} className="text-critical" aria-hidden /> {label ?? "Blocked"}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-2">
      <CircleDashed size={14} aria-hidden /> {label ?? "Idle"}
    </span>
  );
}
