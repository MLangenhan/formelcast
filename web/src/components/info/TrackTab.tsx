import { useMemo } from "react";
import type { LapEntry } from "@/lib/circuitInfo";
import { formatDelta, formatLap, parseTime } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";
import { useCircuitHistory } from "./useCircuitHistory";

/** Fastest lap of the current session (from the feed). */
function useSessionBest(): { seconds: number; num: string } | null {
  const lines = useTiming((s) => s.view.feed.TimingStats?.Lines);
  return useMemo(() => {
    let best: { seconds: number; num: string } | null = null;
    for (const [num, l] of Object.entries(lines ?? {})) {
      const t = parseTime(l?.PersonalBestLapTime?.Value);
      if (t != null && (best == null || t < best.seconds)) best = { seconds: t, num };
    }
    return best;
  }, [lines]);
}

export function TrackTab() {
  const state = useCircuitHistory();
  const best = useSessionBest();
  const drivers = useTiming((s) => s.view.feed.DriverList);
  const sessionName = useTiming((s) => s.view.feed.SessionInfo?.Name ?? "Session");

  if (state.status === "none")
    return (
      <p className="text-muted-foreground text-sm">
        Für diese Session gibt es keine Streckendaten (z. B. Demo-Modus).
      </p>
    );
  if (state.status === "error")
    return (
      <p className="text-muted-foreground text-sm">
        Streckendaten konnten nicht geladen werden ({state.error}).
      </p>
    );
  if (state.status !== "ready")
    return <p className="text-muted-foreground text-sm">Lade Streckendaten…</p>;

  const { circuit, poles, fastestLaps } = state.data;
  const lastPole = poles.find((p) => p.season < circuit.season) ?? null;
  const fastestPole = poles.reduce<LapEntry | null>(
    (a, p) => (a == null || p.seconds < a.seconds ? p : a),
    null,
  );
  const lapRecord = fastestLaps.reduce<LapEntry | null>(
    (a, p) => (a == null || p.seconds < a.seconds ? p : a),
    null,
  );
  const todayTla = best ? (drivers?.[best.num]?.Tla ?? best.num) : null;

  return (
    <div className="flex flex-col gap-7">
      <div>
        <h3 className="font-display text-2xl font-bold">{circuit.name}</h3>
        <p className="text-muted-foreground text-sm">
          {circuit.locality}, {circuit.country} · {circuit.raceName} {circuit.season}, Lauf{" "}
          {circuit.round}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-6">
        <Figure
          label={lastPole ? `Pole ${lastPole.season}` : "Pole Vorjahr"}
          entry={lastPole}
          today={best?.seconds}
        />
        <Figure label="Schnellste Pole" entry={fastestPole} today={best?.seconds} />
        <Figure label="Schnellste Rennrunde" entry={lapRecord} today={best?.seconds} />
      </div>
      {best && (
        <p className="text-muted-foreground -mt-3 text-sm">
          Bestzeit {sessionName} heute:{" "}
          <span className="font-timing text-t-purple">{formatLap(best.seconds)}</span> ({todayTla}).
          Die Deltas oben beziehen sich darauf.
        </p>
      )}

      <div className="grid grid-cols-2 gap-8">
        <History title="Pole-Zeiten" entries={poles} highlight={fastestPole} />
        <History title="Schnellste Rennrunden" entries={fastestLaps} highlight={lapRecord} />
      </div>

      <p className="text-muted-foreground/80 text-xs leading-relaxed">
        Quelle: Jolpica F1 (Nachfolger der Ergast-API). „Schnellste Rennrunde“ ist das Minimum der
        schnellsten Runden je Rennen (Daten ab 2004) und entspricht meist dem offiziellen
        Rundenrekord. Umbauten am Streckenlayout und Reglementwechsel machen Jahre nur bedingt
        vergleichbar.
      </p>
    </div>
  );
}

function Figure({
  label,
  entry,
  today,
}: {
  label: string;
  entry: LapEntry | null;
  today?: number;
}) {
  const delta = entry && today != null ? today - entry.seconds : null;
  return (
    <div className="flex flex-col gap-1">
      <span className="section-title">{label}</span>
      <span className="font-timing text-3xl leading-none">{entry?.time ?? "—"}</span>
      <span className="text-muted-foreground text-sm">
        {entry ? `${entry.code} · ${entry.season}` : "keine Daten"}
      </span>
      {delta != null && (
        <span
          className={cn(
            "font-timing text-sm",
            delta < 0 ? "text-t-green" : "text-muted-foreground",
          )}
        >
          heute {formatDelta(delta)}
        </span>
      )}
    </div>
  );
}

function History({
  title,
  entries,
  highlight,
}: {
  title: string;
  entries: LapEntry[];
  highlight: LapEntry | null;
}) {
  return (
    <div>
      <h4 className="section-title mb-2">{title}</h4>
      <table className="w-full text-sm">
        <tbody>
          {entries.slice(0, 12).map((e) => (
            <tr key={e.season} className="border-row-line border-b">
              <td className="font-timing text-muted-foreground py-1.5 pr-3">{e.season}</td>
              <td className="font-display py-1.5 pr-3 font-semibold" title={e.name}>
                {e.code}
              </td>
              <td
                className={cn("font-timing py-1.5 text-right", e === highlight && "text-t-purple")}
              >
                {e.time}
              </td>
            </tr>
          ))}
          {entries.length === 0 && (
            <tr>
              <td className="text-muted-foreground py-2">Keine Daten.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
