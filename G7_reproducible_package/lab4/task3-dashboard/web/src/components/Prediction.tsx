import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { Prediction as P } from "../../../shared/types";

/** Prediction label: icon + word, with the series colour of the charts. */
export function Prediction({ value }: { value: P }) {
  return value === "DDoS" ? (
    <span className="inline-flex items-center gap-1 font-medium">
      <ShieldAlert size={14} className="text-series-2" aria-hidden /> DDoS
    </span>
  ) : (
    <span className="inline-flex items-center gap-1">
      <ShieldCheck size={14} className="text-series-1" aria-hidden /> BENIGN
    </span>
  );
}
