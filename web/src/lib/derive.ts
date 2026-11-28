/** Derives display rows from the merged feed state. */
import { itemAt, toList } from "./merge";
import {
  flagColor,
  parseGap,
  parseTime,
  segmentColor,
  sessionKind,
  type SegmentColor,
  type SessionKind,
  type TimingColor,
} from "./timing";
import type { FeedState, TimingLine } from "./types";

export interface SessionMeta {
  kind: SessionKind;
  name: string;
  meeting: string;
  circuit: string;
  /** qualifying part 1..3 (0 if not qualifying) */
  part: number;
  /** cars that advance from the current part (qualifying), else null */
  advance: number | null;
}

export function deriveSession(feed: FeedState): SessionMeta {
  const info = feed.SessionInfo ?? {};
  const kind = sessionKind(info.Type, info.Name);
  const td = feed.TimingData ?? {};
  const part = kind === "quali" ? (td.SessionPart ?? 1) : 0;
  let advance: number | null = null;
  if (kind === "quali" && part > 0 && part < 3) {
    const entries = toList(td.NoEntries);
    advance = entries[part] ?? null;
  }
  return {
    kind,
    name: info.Name ?? "",
    meeting: info.Meeting?.Name ?? "",
    circuit: info.Meeting?.Circuit?.ShortName ?? info.Meeting?.Location ?? "",
    part,
    advance,
  };
}

export interface TimeCell {
  value: string;
  color: TimingColor;
  /** value from the previous lap (shown dimmed) */
  stale?: boolean;
}

export interface TyreInfo {
  compound: string;
  age: number | null;
  isNew: boolean;
  stints: number;
}

export type RowStatus = "DNF" | "STOP" | "BOX" | "OUT" | "ELIM" | null;

export interface TowerRow {
  num: string;
  tla: string;
  name: string;
  team: string;
  color: string;
  position: number | null;
  line: number;
  gap: string;
  interval: string;
  catching: boolean;
  last: TimeCell;
  best: TimeCell;
  bestSeconds: number | null;
  sectors: TimeCell[];
  segments: SegmentColor[][];
  tyre: TyreInfo | null;
  stops: number;
  laps: number;
  status: RowStatus;
  knockedOut: boolean;
  danger: boolean;
  pushing: boolean;
  dim: boolean;
}

function gapText(value: string | undefined, leaderLabel: string): string {
  const g = parseGap(value);
  switch (g.kind) {
    case "leader":
      return leaderLabel;
    case "time":
      return `+${g.seconds.toFixed(3)}`;
    case "laps":
      return `+${g.laps} Rd.`;
    default:
      return value ?? "";
  }
}

/**
 * Heuristic for "on a flying lap": not in the pits, at least two minisectors of
 * the current lap done and most of them personal/overall best.
 */
export function isPushing(line: TimingLine): boolean {
  if (line.InPit || line.PitOut || line.Retired || line.Stopped || line.KnockedOut) return false;
  let done = 0;
  let fast = 0;
  for (const sector of toList(line.Sectors)) {
    for (const seg of toList(sector?.Segments)) {
      const c = segmentColor(seg?.Status);
      if (c === "none") continue;
      if (c === "pit") return false;
      done++;
      if (c === "green" || c === "purple") fast++;
    }
  }
  return done >= 2 && fast / done >= 0.6;
}

export function deriveRows(feed: FeedState, meta: SessionMeta): TowerRow[] {
  const lines = feed.TimingData?.Lines ?? {};
  const drivers = feed.DriverList ?? {};
  const app = feed.TimingAppData?.Lines ?? {};
  const stats = feed.TimingStats?.Lines ?? {};
  const partIdx = Math.max(0, meta.part - 1);
  const status = feed.SessionStatus?.Status;
  const sessionRunning = status == null || status === "Started";
  const rows: TowerRow[] = [];

  // pole time in qualifying (for computing missing gaps)
  let pole: number | null = null;
  if (meta.kind === "quali") {
    for (const l of Object.values(lines)) {
      const t = parseTime(itemAt(l?.BestLapTimes, partIdx)?.Value);
      if (t != null && (pole == null || t < pole)) pole = t;
    }
  }

  for (const [num, line] of Object.entries(lines)) {
    if (!line || typeof line !== "object") continue;
    const d = drivers[num] ?? {};
    const position = line.Position ? Number(line.Position) : null;
    const sectors = toList(line.Sectors);
    const anyCurrent = sectors.some((s) => !!s?.Value);
    const sectorCells: TimeCell[] = [0, 1, 2].map((i) => {
      const s = sectors[i];
      if (s?.Value) return { value: s.Value, color: flagColor(s) };
      if (s?.PreviousValue && !anyCurrent)
        return { value: s.PreviousValue, color: "none", stale: true };
      return { value: "", color: "none" };
    });
    const segments = [0, 1, 2].map((i) =>
      toList(sectors[i]?.Segments).map((seg) => segmentColor(seg?.Status)),
    );

    const stints = toList(app[num]?.Stints);
    const stint = stints[stints.length - 1];
    const tyre: TyreInfo | null = stint?.Compound
      ? {
          compound: stint.Compound,
          age: stint.TotalLaps ?? null,
          isNew: String(stint.New).toLowerCase() === "true",
          stints: stints.length,
        }
      : null;

    let gap = "";
    let interval = "";
    let catching = false;
    let bestValue = line.BestLapTime?.Value ?? "";
    if (meta.kind === "race") {
      gap = gapText(line.GapToLeader, "Leader");
      interval = gapText(line.IntervalToPositionAhead?.Value, "");
      catching = !!line.IntervalToPositionAhead?.Catching;
    } else if (meta.kind === "quali") {
      const st = itemAt(line.Stats, partIdx);
      bestValue = itemAt(line.BestLapTimes, partIdx)?.Value ?? "";
      const best = parseTime(bestValue);
      gap =
        st?.TimeDiffToFastest ||
        (best != null && pole != null && best > pole ? `+${(best - pole).toFixed(3)}` : "");
      interval = st?.TimeDiffToPositionAhead ?? "";
      if (line.KnockedOut) {
        // eliminated drivers keep their best time from the part they dropped out in
        const own = toList(line.BestLapTimes).filter((b) => b?.Value);
        bestValue = own[own.length - 1]?.Value ?? bestValue;
        gap = "";
        interval = "";
      }
    } else {
      gap = line.TimeDiffToFastest ?? "";
      interval = line.TimeDiffToPositionAhead ?? "";
    }

    const statPos = stats[num]?.PersonalBestLapTime?.Position;
    const bestSeconds = parseTime(bestValue);
    let bestColor: TimingColor = "none";
    if (bestValue) {
      if (meta.kind === "quali")
        bestColor = pole != null && bestSeconds === pole && !line.KnockedOut ? "purple" : "none";
      else bestColor = statPos === 1 ? "purple" : "none";
    }

    let status: RowStatus = null;
    if (line.Retired) status = "DNF";
    else if (line.Stopped) status = "STOP";
    else if (line.KnockedOut) status = "ELIM";
    else if (line.InPit) status = "BOX";
    else if (line.PitOut) status = "OUT";

    const knockedOut = !!line.KnockedOut;
    const danger =
      meta.advance != null && position != null && position > meta.advance && !knockedOut;

    rows.push({
      num,
      tla: d.Tla ?? num,
      name: d.FullName ?? d.BroadcastName ?? num,
      team: d.TeamName ?? "",
      color: d.TeamColour ? `#${d.TeamColour.replace(/^#/, "")}` : "#888888",
      position,
      line: line.Line ?? position ?? 99,
      gap,
      interval,
      catching,
      last: { value: line.LastLapTime?.Value ?? "", color: flagColor(line.LastLapTime) },
      best: { value: bestValue, color: bestColor },
      bestSeconds,
      sectors: sectorCells,
      segments,
      tyre,
      stops: line.NumberOfPitStops ?? 0,
      laps: line.NumberOfLaps ?? 0,
      status,
      knockedOut,
      danger,
      pushing: meta.kind !== "race" && sessionRunning && isPushing(line),
      dim: !!line.Retired || knockedOut,
    });
  }

  rows.sort((a, b) => a.line - b.line || (a.position ?? 99) - (b.position ?? 99));

  // The live feed does not always fill TimeDiffToPositionAhead: derive it from best laps.
  if (meta.kind !== "race") {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i]!;
      const prev = rows[i - 1]!;
      if (
        !row.interval &&
        !row.knockedOut &&
        row.bestSeconds != null &&
        prev.bestSeconds != null &&
        !prev.knockedOut
      ) {
        row.interval = `+${Math.max(0, row.bestSeconds - prev.bestSeconds).toFixed(3)}`;
      }
    }
  }
  return rows;
}
