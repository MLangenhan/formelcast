/** Parsing and colour helpers for timing values. */
import type { FlaggedValue } from "./types";

/** "1:31.234" | "31.234" | "1:02:03.4" -> seconds, empty/invalid -> null */
export function parseTime(value: string | undefined | null): number | null {
  if (!value) return null;
  const parts = value.trim().split(":");
  let secs = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isFinite(n)) return null;
    secs = secs * 60 + n;
  }
  return Number.isFinite(secs) && value.trim() !== "" ? secs : null;
}

export type Gap =
  | { kind: "leader"; lap: number | null }
  | { kind: "time"; seconds: number }
  | { kind: "laps"; laps: number }
  | { kind: "none" };

/** "+1.234" | "1L" | "2 L" | "LAP 12" | "" */
export function parseGap(value: string | undefined | null): Gap {
  if (!value) return { kind: "none" };
  const v = value.trim().toUpperCase();
  const lap = /^LAP\s*(\d+)$/.exec(v);
  if (lap) return { kind: "leader", lap: Number(lap[1]) };
  const laps = /^\+?(\d+)\s*L(APS?)?$/.exec(v);
  if (laps) return { kind: "laps", laps: Number(laps[1]) };
  const n = Number(v.replace("+", ""));
  if (Number.isFinite(n)) return { kind: "time", seconds: n };
  return { kind: "none" };
}

export function formatGap(gap: Gap): string {
  switch (gap.kind) {
    case "leader":
      return "Leader";
    case "time":
      return `+${gap.seconds.toFixed(3)}`;
    case "laps":
      return `+${gap.laps} Rd.`;
    default:
      return "";
  }
}

export function formatLap(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m > 0 ? `${m}:${s.toFixed(3).padStart(6, "0")}` : s.toFixed(3);
}

export function formatDelta(seconds: number | null | undefined, digits = 3): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const rounded = Number(seconds.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "±";
  return `${sign}${Math.abs(rounded).toFixed(digits)}`;
}

export type TimingColor = "purple" | "green" | "yellow" | "none";

export function flagColor(v: FlaggedValue | undefined | null): TimingColor {
  if (!v || !v.Value) return "none";
  if (v.OverallFastest) return "purple";
  if (v.PersonalFastest) return "green";
  return "yellow";
}

export type SegmentColor = "purple" | "green" | "yellow" | "pit" | "none" | "other";

/**
 * Minisector status codes (community documentation, not from FastF1):
 * 2048 = yellow (completed, no improvement), 2049 = green (personal best),
 * 2051 = purple (overall best), 2064 = pit lane, 0 = not yet completed.
 * Unknown codes render as a neutral colour.
 */
export const SEGMENT_STATUS: Record<number, SegmentColor> = {
  0: "none",
  2048: "yellow",
  2049: "green",
  2051: "purple",
  2064: "pit",
};

export function segmentColor(status: number | undefined): SegmentColor {
  if (status == null) return "none";
  return SEGMENT_STATUS[status] ?? "other";
}

export interface TrackStatusInfo {
  code: string;
  label: string;
  tone: "green" | "yellow" | "sc" | "vsc" | "red" | "neutral";
}

/** Track status codes as used by FastF1 (fastf1/livetiming/data.py). */
export function trackStatusInfo(code: string | undefined): TrackStatusInfo {
  switch (code) {
    case "1":
      return { code, label: "Grün", tone: "green" };
    case "2":
      return { code, label: "Gelb", tone: "yellow" };
    case "4":
      return { code, label: "Safety Car", tone: "sc" };
    case "5":
      return { code, label: "Rote Flagge", tone: "red" };
    case "6":
      return { code, label: "Virtual Safety Car", tone: "vsc" };
    case "7":
      return { code, label: "VSC endet", tone: "vsc" };
    default:
      return { code: code ?? "", label: "—", tone: "neutral" };
  }
}

export type SessionKind = "race" | "quali" | "practice" | "unknown";

export function sessionKind(type: string | undefined, name?: string): SessionKind {
  const t = (type ?? "").toLowerCase();
  const n = (name ?? "").toLowerCase();
  if (t === "race" || n === "race" || n === "sprint") return "race";
  if (t === "qualifying" || n.includes("qualifying") || n.includes("shootout")) return "quali";
  if (t === "practice" || n.includes("practice")) return "practice";
  return "unknown";
}

/** "01:02:03" -> seconds */
export function parseClock(value: string | undefined): number | null {
  if (!value) return null;
  const parts = value.split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const mm = String(m).padStart(2, "0");
  const sss = String(ss).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${sss}` : `${mm}:${sss}`;
}
