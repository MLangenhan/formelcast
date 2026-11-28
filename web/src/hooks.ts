import { useEffect, useMemo, useState } from "react";
import { itemAt } from "@/lib/merge";
import { deriveRows, deriveSession, type SessionMeta, type TowerRow } from "@/lib/derive";
import { parseTime, trackStatusInfo, type TrackStatusInfo } from "@/lib/timing";
import { useSettings } from "@/store/settings";
import { useTiming } from "@/store/timing";

export function useSessionMeta(): SessionMeta {
  const info = useTiming((s) => s.view.feed.SessionInfo);
  const part = useTiming((s) => s.view.feed.TimingData?.SessionPart);
  const entries = useTiming((s) => s.view.feed.TimingData?.NoEntries);
  return useMemo(
    () =>
      deriveSession({ SessionInfo: info, TimingData: { SessionPart: part, NoEntries: entries } }),
    [info, part, entries],
  );
}

export function useTowerRows(): { rows: TowerRow[]; meta: SessionMeta } {
  const meta = useSessionMeta();
  const td = useTiming((s) => s.view.feed.TimingData);
  const dl = useTiming((s) => s.view.feed.DriverList);
  const app = useTiming((s) => s.view.feed.TimingAppData);
  const stats = useTiming((s) => s.view.feed.TimingStats);
  const status = useTiming((s) => s.view.feed.SessionStatus);
  const rows = useMemo(
    () =>
      deriveRows(
        {
          TimingData: td,
          DriverList: dl,
          TimingAppData: app,
          TimingStats: stats,
          SessionStatus: status,
        },
        meta,
      ),
    [td, dl, app, stats, status, meta],
  );
  return { rows, meta };
}

/** Re-render every `ms` milliseconds (for clocks). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** The wall-clock time the dashboard currently shows (now − delay). */
export function useDisplayNow(ms = 1000): number {
  const now = useNow(ms);
  const delay = useSettings((s) => s.delay);
  return now - delay * 1000;
}

/**
 * Returns a counter that increases whenever `value` changes after the first
 * render while `active` is true. Use it as a React key to (re)start a CSS
 * animation, so only real changes glow, not the initial load.
 */
export function useChangeCounter(value: unknown, active: boolean): number {
  const [state, setState] = useState({ value, count: 0 });
  if (state.value !== value) {
    // adjust state during render (React's recommended pattern for derived resets)
    setState({ value, count: active ? state.count + 1 : state.count });
  }
  return state.count;
}

export function useMediaQuery(query: string): boolean {
  const get = () =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : true;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const on = () => setMatches(mql.matches);
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, [query]);
  return matches;
}

export function useTrackStatus(): TrackStatusInfo {
  const code = useTiming((s) => s.view.feed.TrackStatus?.Status);
  return trackStatusInfo(code);
}

export interface IdealLap {
  num: string;
  tla: string;
  color: string;
  ideal: number | null;
  best: number | null;
  sectors: (number | null)[];
}

export function useIdealLaps(): IdealLap[] {
  const stats = useTiming((s) => s.view.feed.TimingStats?.Lines);
  const drivers = useTiming((s) => s.view.feed.DriverList);
  return useMemo(() => {
    const out: IdealLap[] = [];
    for (const [num, line] of Object.entries(stats ?? {})) {
      const sectors = [0, 1, 2].map((i) => parseTime(itemAt(line?.BestSectors, i)?.Value));
      const ideal = sectors.every((s) => s != null)
        ? sectors.reduce<number>((a, b) => a + (b ?? 0), 0)
        : null;
      const d = drivers?.[num];
      out.push({
        num,
        tla: d?.Tla ?? num,
        color: `#${d?.TeamColour ?? "888888"}`,
        ideal,
        best: parseTime(line?.PersonalBestLapTime?.Value),
        sectors,
      });
    }
    return out;
  }, [stats, drivers]);
}
