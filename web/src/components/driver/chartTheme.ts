/** Chart styling shared by all Recharts charts (validated on the dark surface). */
export const SERIES_A = "#2fa8d6";
export const SERIES_B = "#dc842a";

export const axisProps = {
  stroke: "var(--border)",
  tick: { fill: "var(--muted-foreground)", fontSize: 11, fontFamily: "var(--font-mono)" },
  tickLine: false,
  axisLine: false,
} as const;

export const gridProps = {
  stroke: "var(--border)",
  strokeOpacity: 0.5,
  vertical: false,
} as const;

/** y-domain that ignores pit/SC outliers: [min − pad, median × 1.06]. */
export function lapDomain(values: number[]): [number, number] {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return [0, 1];
  const median = v[Math.floor(v.length / 2)]!;
  const lo = v[0]! - 0.3;
  const hi = Math.max(lo + 1, Math.min(v[v.length - 1]! + 0.3, median * 1.06));
  return [Math.floor(lo * 2) / 2, Math.ceil(hi * 2) / 2];
}

/** Compact axis label: 91.5 -> "1:31.5" */
export function formatAxisLap(v: number): string {
  if (!Number.isFinite(v)) return "";
  const m = Math.floor(v / 60);
  const s = v - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
