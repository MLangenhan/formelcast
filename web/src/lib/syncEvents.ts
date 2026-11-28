/**
 * Log of events that are easy to spot on TV, with their *arrival* time.
 *
 * Used by the sync mode: when something happens on TV, press the button and
 * pick the matching event; the delay is "press time − arrival time".
 */
import { toList } from "./merge";
import { trackStatusInfo } from "./timing";
import type {
  FeedMessage,
  LapCount,
  RaceControlMessages,
  SessionStatus,
  TimingData,
  TrackStatus,
} from "./types";

export type SyncKind = "lap" | "pit" | "track" | "session" | "flag" | "leader";

export interface SyncEvent {
  id: number;
  kind: SyncKind;
  ts: number;
  /** racing number for driver events */
  num?: string;
  /** main text, e.g. a lap time or "Safety Car" */
  text: string;
  /** extra info, e.g. lap number */
  detail?: string;
}

export const SYNC_KIND_LABEL: Record<SyncKind, string> = {
  lap: "Ziellinie",
  pit: "Box",
  track: "Track-Status",
  session: "Session",
  flag: "Race Control",
  leader: "Führender",
};

const SESSION_DE: Record<string, string> = {
  Started: "Session gestartet",
  Inactive: "Session unterbrochen/Pause",
  Aborted: "Session abgebrochen",
  Finished: "Session beendet",
  Finalised: "Ergebnis final",
  Ends: "Session endet",
};

export class SyncEventLog {
  private events: SyncEvent[] = [];
  private nextId = 1;
  private lastTrack: string | undefined;
  private lastSession: string | undefined;
  private lastLap: number | undefined;
  private rcSeen = new Set<string>();
  private readonly max: number;

  constructor(max = 400) {
    this.max = max;
  }

  clear(): void {
    this.events = [];
    this.lastTrack = this.lastSession = undefined;
    this.lastLap = undefined;
    this.rcSeen.clear();
  }

  private add(e: Omit<SyncEvent, "id">): void {
    this.events.push({ ...e, id: this.nextId++ });
    if (this.events.length > this.max) this.events.splice(0, this.events.length - this.max);
  }

  ingest(msg: FeedMessage): void {
    const { ts } = msg;
    switch (msg.topic) {
      case "TimingData": {
        const lines = (msg.data as TimingData | null)?.Lines;
        if (!lines) return;
        for (const [num, line] of Object.entries(lines)) {
          if (!line) continue;
          const value = line.LastLapTime?.Value;
          if (value) {
            this.add({
              kind: "lap",
              ts,
              num,
              text: value,
              detail: line.NumberOfLaps != null ? `Runde ${line.NumberOfLaps}` : undefined,
            });
          }
          if (line.InPit === true) this.add({ kind: "pit", ts, num, text: "fährt in die Box" });
          if (line.PitOut === true) this.add({ kind: "pit", ts, num, text: "verlässt die Box" });
        }
        return;
      }
      case "TrackStatus": {
        const status = (msg.data as TrackStatus | null)?.Status;
        if (!status || status === this.lastTrack) return;
        const first = this.lastTrack === undefined;
        this.lastTrack = status;
        if (!first) this.add({ kind: "track", ts, text: trackStatusInfo(status).label });
        return;
      }
      case "SessionStatus": {
        const status = (msg.data as SessionStatus | null)?.Status;
        if (!status || status === this.lastSession) return;
        const first = this.lastSession === undefined;
        this.lastSession = status;
        if (!first || status === "Started")
          this.add({ kind: "session", ts, text: SESSION_DE[status] ?? status });
        return;
      }
      case "LapCount": {
        const lap = (msg.data as LapCount | null)?.CurrentLap;
        if (lap == null || lap === this.lastLap) return;
        const first = this.lastLap === undefined;
        this.lastLap = lap;
        if (!first) this.add({ kind: "leader", ts, text: `beginnt Runde ${lap}` });
        return;
      }
      case "RaceControlMessages": {
        const raw = (msg.data as RaceControlMessages | null)?.Messages;
        const list = Array.isArray(raw) ? raw : raw ? Object.values(raw) : [];
        for (const m of toList(list)) {
          if (!m?.Message) continue;
          const key = `${m.Utc ?? ""}|${m.Message}`;
          if (this.rcSeen.has(key)) continue;
          this.rcSeen.add(key);
          // Only messages that show up as a TV graphic or are visible on track
          if (m.Category === "Flag" || m.Category === "SafetyCar") {
            this.add({ kind: "flag", ts, text: m.Message });
          }
        }
        return;
      }
    }
  }

  /** Events that arrived at or before `at` (newest first), at most `maxAgeMs` old. */
  before(at: number, maxAgeMs = 180_000): SyncEvent[] {
    const out: SyncEvent[] = [];
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i]!;
      if (e.ts > at) continue;
      if (at - e.ts > maxAgeMs) break;
      out.push(e);
    }
    return out;
  }
}

/** Delay (seconds) that aligns `ev` with a button press at `pressedAt`. */
export function delayFromEvent(ev: { ts: number }, pressedAt: number, max = 120): number {
  const d = (pressedAt - ev.ts) / 1000;
  return Math.round(Math.min(max, Math.max(0, d)) * 10) / 10;
}

/**
 * Delay from comparing the session clock: the dashboard clock (remaining time
 * of the last ExtrapolatedClock message, `remaining` seconds at `clockTs`)
 * should show `tvRemaining` right now.
 */
export function delayFromClock(
  remaining: number,
  clockTs: number,
  tvRemaining: number,
  now: number,
): number {
  // displayed = remaining − (now − delay − clockTs)  ⇒  delay = now − clockTs − (remaining − tv)
  return (now - clockTs - (remaining - tvRemaining) * 1000) / 1000;
}
