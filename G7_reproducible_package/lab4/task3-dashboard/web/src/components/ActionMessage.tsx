import { CircleAlert, CircleCheck } from "lucide-react";

/** Shown under the controls while the Task 2 cycle is not running. */
export function NotRunningNote() {
  return (
    <p role="status" className="mt-2 inline-flex items-center gap-1 text-xs text-ink-2">
      <CircleAlert size={14} aria-hidden /> Actions are off: the Task 2 cycle is not running.
    </p>
  );
}

export function ActionMessage({ error, success }: { error: Error | null; success?: string }) {
  if (error)
    return (
      <p role="alert" className="mt-2 inline-flex items-center gap-1 text-xs">
        <CircleAlert size={14} className="text-critical" aria-hidden /> {error.message}
      </p>
    );
  if (success)
    return (
      <p role="status" className="mt-2 inline-flex items-center gap-1 text-xs text-good-text">
        <CircleCheck size={14} className="text-good" aria-hidden /> {success}
      </p>
    );
  return null;
}
