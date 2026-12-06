const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");

/** 1,284 / 12.9K / 4.2M - full under 10,000. */
export const fmt = (n: number) => (Math.abs(n) < 10_000 ? full.format(n) : compact.format(n));
export const fmtFull = (n: number) => full.format(n);

/** "20:17:50" from "2026-12-05 20:17:50". */
export const clock = (t: string) => t.slice(11, 19) || t;

export function ago(s: number | null): string {
  if (s === null) return "never";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

/** Keep the items within `windowS` seconds of the newest one (data time, not browser time). */
export function lastWindow<T>(items: T[], time: (x: T) => string, windowS: number | null): T[] {
  if (windowS === null || items.length === 0) return items;
  const newest = Math.max(...items.map((x) => Date.parse(time(x))));
  return items.filter((x) => newest - Date.parse(time(x)) <= windowS * 1000);
}
