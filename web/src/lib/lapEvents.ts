/**
 * Tracks when each driver's lap times *arrived* (receive time, not apply
 * time). The sync assistant uses this: when a car crosses the line on TV, the
 * delay is "now − arrival time of that lap".
 */
import type { FeedMessage, TimingData } from "./types";

export interface LapEvent {
  num: string;
  ts: number;
  value: string;
  lap: number | null;
}

export class LapEventLog {
  private events = new Map<string, LapEvent[]>();

  private readonly keep: number;

  constructor(keep = 6) {
    this.keep = keep;
  }

  clear(): void {
    this.events.clear();
  }

  ingest(msg: FeedMessage): void {
    if (msg.topic !== "TimingData") return;
    const lines = (msg.data as TimingData | null)?.Lines;
    if (!lines) return;
    for (const [num, line] of Object.entries(lines)) {
      const value = line?.LastLapTime?.Value;
      if (!value) continue;
      const list = this.events.get(num) ?? [];
      list.push({ num, ts: msg.ts, value, lap: line.NumberOfLaps ?? null });
      if (list.length > this.keep) list.shift();
      this.events.set(num, list);
    }
  }

  /** Most recent lap event per driver that arrived at or before `at`. */
  latestBefore(at: number, maxAgeMs = 180_000): LapEvent[] {
    const out: LapEvent[] = [];
    for (const list of this.events.values()) {
      for (let i = list.length - 1; i >= 0; i--) {
        const ev = list[i]!;
        if (ev.ts <= at) {
          if (at - ev.ts <= maxAgeMs) out.push(ev);
          break;
        }
      }
    }
    return out.sort((a, b) => b.ts - a.ts);
  }
}

/** Delay (seconds) that aligns `ev` with a button press at `pressedAt`. */
export function delayFromLapEvent(ev: LapEvent, pressedAt: number, max = 120): number {
  const d = (pressedAt - ev.ts) / 1000;
  return Math.round(Math.min(max, Math.max(0, d)) * 10) / 10;
}
