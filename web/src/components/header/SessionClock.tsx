import { CloudRain, Droplets, Thermometer, Wind } from "lucide-react";
import { useDisplayNow, useSessionMeta } from "@/hooks";
import { formatClock, parseClock } from "@/lib/timing";
import { useTiming } from "@/store/timing";

export function LapOrClock() {
  const meta = useSessionMeta();
  const lap = useTiming((s) => s.view.feed.LapCount);
  const clock = useTiming((s) => s.view.feed.ExtrapolatedClock);
  const clockTs = useTiming((s) => s.view.clockTs);
  const status = useTiming((s) => s.view.feed.SessionStatus?.Status);
  const displayNow = useDisplayNow(500);

  let remaining: number | null = parseClock(clock?.Remaining);
  if (remaining != null && clock?.Extrapolating) {
    // Count from when the message arrived (works for live and replays alike).
    const since = (displayNow - (clockTs ?? Date.parse(clock.Utc ?? ""))) / 1000;
    if (Number.isFinite(since)) remaining = Math.max(0, remaining - Math.max(0, since));
  }

  return (
    <div className="flex items-center gap-4">
      {meta.kind === "race" && lap?.CurrentLap != null && (
        <div className="flex items-baseline gap-1.5">
          <span className="label-caps text-muted-foreground text-[11px]">Runde</span>
          <span className="font-timing text-lg font-semibold">{lap.CurrentLap}</span>
          {lap.TotalLaps != null && (
            <span className="font-timing text-muted-foreground text-sm">/ {lap.TotalLaps}</span>
          )}
        </div>
      )}
      {remaining != null && (meta.kind !== "race" || !lap?.CurrentLap) && (
        <div className="flex items-baseline gap-1.5">
          <span className="label-caps text-muted-foreground text-[11px]">
            {meta.kind === "quali" && meta.part ? `Q${meta.part}` : "Rest"}
          </span>
          <span className="font-timing text-lg font-semibold">{formatClock(remaining)}</span>
        </div>
      )}
      {status && status !== "Started" && (
        <span className="label-caps bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px]">
          {STATUS_DE[status] ?? status}
        </span>
      )}
    </div>
  );
}

const STATUS_DE: Record<string, string> = {
  Inactive: "Pause",
  Finished: "Beendet",
  Finalised: "Final",
  Ends: "Endet",
  Aborted: "Abgebrochen",
};

export function Weather() {
  const w = useTiming((s) => s.view.feed.WeatherData);
  if (!w) return null;
  const rain = w.Rainfall && w.Rainfall !== "0";
  return (
    <div
      className="font-timing text-muted-foreground hidden items-center gap-3 text-xs xl:flex"
      aria-label="Wetter"
    >
      <span className="flex items-center gap-1" title="Luft / Strecke">
        <Thermometer className="size-3.5" />
        <span className="text-foreground">{Number(w.AirTemp).toFixed(1)}°</span>/
        <span className="text-foreground">{Number(w.TrackTemp).toFixed(1)}°</span>
      </span>
      <span className="flex items-center gap-1" title="Luftfeuchtigkeit">
        <Droplets className="size-3.5" />
        {Math.round(Number(w.Humidity))}%
      </span>
      <span className="flex items-center gap-1" title="Wind">
        <Wind
          className="size-3.5"
          style={{ transform: `rotate(${Number(w.WindDirection) || 0}deg)` }}
        />
        {Number(w.WindSpeed).toFixed(1)} m/s
      </span>
      {rain && (
        <span className="text-t-wet flex items-center gap-1" title="Regen">
          <CloudRain className="text-tyre-wet size-3.5" /> Regen
        </span>
      )}
    </div>
  );
}
