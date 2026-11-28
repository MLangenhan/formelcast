import { useEffect, useState } from "react";
import { loadCircuitHistory, type CircuitHistory } from "@/lib/circuitInfo";
import { useTiming } from "@/store/timing";

type State =
  | { status: "loading" }
  | { status: "ready"; data: CircuitHistory }
  | { status: "none" }
  | { status: "error"; error: string };

const pending = new Map<string, Promise<CircuitHistory | null>>();

/** Circuit history for the current session (Jolpica), shared between tabs. */
export function useCircuitHistory(): State {
  const start = useTiming((s) => s.view.feed.SessionInfo?.StartDate);
  const synthetic = useTiming((s) => s.view.feed.SessionInfo?.Path === "synthetic/");
  // result tagged with the session it belongs to; anything else counts as loading
  const [result, setResult] = useState<{ key: string; state: State } | null>(null);

  useEffect(() => {
    if (!start || synthetic) return;
    let alive = true;
    let p = pending.get(start);
    if (!p) {
      p = loadCircuitHistory(start);
      pending.set(start, p);
      p.catch(() => pending.delete(start));
    }
    p.then(
      (data) =>
        alive &&
        setResult({ key: start, state: data ? { status: "ready", data } : { status: "none" } }),
      (err: unknown) =>
        alive &&
        setResult({
          key: start,
          state: { status: "error", error: err instanceof Error ? err.message : String(err) },
        }),
    );
    return () => {
      alive = false;
    };
  }, [start, synthetic]);

  if (synthetic || !start) return { status: "none" };
  return result && result.key === start ? result.state : { status: "loading" };
}
