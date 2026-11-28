import { CloudRain, Droplets, Navigation, Thermometer } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { axisProps, gridProps, SERIES_A, SERIES_B } from "@/components/driver/chartTheme";
import { loadForecast, type ForecastSlot } from "@/lib/weatherApi";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";
import { useCircuitHistory } from "./useCircuitHistory";

const RadarMap = lazy(() => import("./RadarMap").then((m) => ({ default: m.RadarMap })));

const time = (ts: number) =>
  new Date(ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

export function WeatherTab() {
  const w = useTiming((s) => s.view.feed.WeatherData);
  const samples = useTiming((s) => s.view.history.weather);
  const circuit = useCircuitHistory();
  const coords = circuit.status === "ready" ? circuit.data.circuit : null;

  return (
    <div className="flex flex-col gap-7">
      <div className="grid grid-cols-5 gap-4">
        <Stat
          icon={<Thermometer />}
          label="Luft"
          value={w?.AirTemp ? `${Number(w.AirTemp).toFixed(1)}°` : "—"}
        />
        <Stat
          icon={<Thermometer />}
          label="Strecke"
          value={w?.TrackTemp ? `${Number(w.TrackTemp).toFixed(1)}°` : "—"}
        />
        <Stat
          icon={<Droplets />}
          label="Feuchte"
          value={w?.Humidity ? `${Math.round(Number(w.Humidity))} %` : "—"}
        />
        <Stat
          icon={
            <Navigation
              style={{ transform: `rotate(${(Number(w?.WindDirection) || 0) + 180}deg)` }}
            />
          }
          label="Wind"
          value={w?.WindSpeed ? `${Number(w.WindSpeed).toFixed(1)} m/s` : "—"}
        />
        <Stat
          icon={<CloudRain />}
          label="Regen"
          value={w?.Rainfall && w.Rainfall !== "0" ? "Ja" : "Nein"}
          tone={w?.Rainfall && w.Rainfall !== "0" ? "text-tyre-wet" : undefined}
        />
      </div>

      <section>
        <h3 className="section-title mb-2">Temperaturverlauf (°C)</h3>
        {samples.length >= 2 ? (
          <div className="h-44">
            <ResponsiveContainer>
              <LineChart data={samples} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis
                  dataKey="ts"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={time}
                  {...axisProps}
                />
                <YAxis
                  width={34}
                  domain={["dataMin - 1", "dataMax + 1"]}
                  tickFormatter={(v: number) => v.toFixed(0)}
                  {...axisProps}
                />
                <Tooltip
                  labelFormatter={(v) => time(Number(v))}
                  formatter={(v) => `${Number(v).toFixed(1)} °C`}
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />
                <Line
                  dataKey="track"
                  name="Strecke"
                  stroke={SERIES_B}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="air"
                  name="Luft"
                  stroke={SERIES_A}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            Der Verlauf füllt sich während der Session (ein Wert pro Minute).
          </p>
        )}
      </section>

      {coords ? (
        <>
          <Forecast lat={coords.lat} lon={coords.lon} />
          <section>
            <h3 className="section-title mb-2">Regenradar</h3>
            <Suspense fallback={<div className="bg-muted h-80 rounded-md" />}>
              <RadarMap lat={coords.lat} lon={coords.lon} />
            </Suspense>
          </section>
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          {circuit.status === "loading"
            ? "Lade Streckenposition…"
            : "Radar und Vorhersage brauchen die Streckenposition (nicht im Demo-Modus)."}
        </p>
      )}
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs [&_svg]:size-3.5">
        {icon}
        {label}
      </span>
      <span className={cn("font-timing text-2xl leading-none", tone)}>{value}</span>
    </div>
  );
}

function Forecast({ lat, lon }: { lat: number; lon: number }) {
  const [slots, setSlots] = useState<ForecastSlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadForecast(lat, lon).then(
      (s) => alive && setSlots(s),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
    };
  }, [lat, lon]);

  return (
    <section>
      <h3 className="section-title mb-2">Niederschlag nächste 3 h (15-Minuten-Raster)</h3>
      {error && (
        <p className="text-muted-foreground text-sm">Vorhersage nicht verfügbar ({error}).</p>
      )}
      {!error && !slots && <p className="text-muted-foreground text-sm">Lade Vorhersage…</p>}
      {slots && (
        <div className="grid grid-cols-12 gap-1">
          {slots.map((s) => {
            const p = s.probability ?? 0;
            return (
              <div
                key={s.time}
                className="flex flex-col items-center gap-1"
                title={`${time(s.time)}: ${s.precipitation.toFixed(1)} mm, ${p} %`}
              >
                <div className="bg-muted/60 flex h-16 w-full items-end rounded-sm">
                  <div
                    className="bg-tyre-wet w-full rounded-sm"
                    style={{ height: `${Math.max(2, p)}%`, opacity: 0.35 + p / 160 }}
                  />
                </div>
                <span className="font-timing text-[11px]">{p} %</span>
                <span className="font-timing text-muted-foreground text-[10px]">
                  {time(s.time)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
