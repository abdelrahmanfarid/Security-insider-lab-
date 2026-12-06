import { Moon, Shield, Sun } from "lucide-react";
import type { Theme } from "../theme";
import { StatusBadge } from "./StatusBadge";

export function Header({
  live,
  theme,
  onTheme,
}: {
  live: boolean | undefined;
  theme: Theme;
  onTheme: (t: Theme) => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Shield className="text-accent" size={28} aria-hidden />
        <div>
          <h1 className="text-lg font-semibold">Real-time DDoS defense</h1>
          <p className="text-xs text-ink-2">
            Lab 4 · capture → CICFlowMeter → Decision Tree → XDP filter
          </p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        {live === undefined ? null : live ? (
          <StatusBadge kind="live" label="Live: filter agent running" />
        ) : (
          <StatusBadge kind="idle" label="Not running: showing the last recorded run" />
        )}
        <button
          type="button"
          onClick={() => onTheme(theme === "dark" ? "light" : "dark")}
          className="rounded-lg border border-line p-2 text-ink-2 hover:text-ink"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
