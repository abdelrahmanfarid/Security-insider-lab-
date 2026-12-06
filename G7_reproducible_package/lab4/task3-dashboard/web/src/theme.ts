import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

/** Hex values for SVG chart marks (Recharts sets them as attributes, not CSS). */
export const chartColors = {
  light: { series1: "#257de0", series2: "#f47230", grid: "#e7e7e7", axis: "#c2c2c2", ink2: "#666666", surface: "#ffffff" },
  dark: { series1: "#338ced", series2: "#e76624", grid: "#303030", axis: "#474747", ink2: "#9c9c9c", surface: "#191919" },
} as const;

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(
    (document.documentElement.dataset.theme as Theme | undefined) ?? "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  return [theme, setTheme];
}
