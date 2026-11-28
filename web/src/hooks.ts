import { useEffect, useMemo, useRef, useState } from "react";
import { deriveRows, deriveSession, type SessionMeta, type TowerRow } from "@/lib/derive";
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
  const rows = useMemo(
    () =>
      deriveRows({ TimingData: td, DriverList: dl, TimingAppData: app, TimingStats: stats }, meta),
    [td, dl, app, stats, meta],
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
  const prev = useRef(value);
  const mounted = useRef(false);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      prev.current = value;
      return;
    }
    if (prev.current !== value) {
      prev.current = value;
      if (active) setCount((c) => c + 1);
    }
  }, [value, active]);
  return count;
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
