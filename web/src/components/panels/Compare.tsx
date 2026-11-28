import { X } from "lucide-react";
import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useIdealLaps } from "@/components/panels/BestSectors";
import {
  axisProps,
  formatAxisLap,
  gridProps,
  lapDomain,
  SERIES_A,
  SERIES_B,
} from "@/components/driver/chartTheme";
import { ChartTooltip } from "@/components/driver/ChartTooltip";
import { useSessionMeta } from "@/hooks";
import { formatDelta, parseTime } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";
import { Panel } from "./Panel";

export function Compare({ className }: { className?: string }) {
  const pinned = useUi((s) => s.pinned);
  const togglePin = useUi((s) => s.togglePin);
  const drivers = useTiming((s) => s.view.feed.DriverList);
  const history = useTiming((s) => s.view.history.laps);
  const lines = useTiming((s) => s.view.feed.TimingData?.Lines);
  const ideal = useIdealLaps();
  const meta = useSessionMeta();
  const [a, b] = pinned;

  const data = useMemo(() => {
    if (!a || !b) return [];
    const la = new Map((history[a] ?? []).map((l) => [l.lap, l]));
    const lb = new Map((history[b] ?? []).map((l) => [l.lap, l]));
    const laps = [...new Set([...la.keys(), ...lb.keys()])].sort((x, y) => x - y);
    return laps.map((lap) => {
      const ra = la.get(lap);
      const rb = lb.get(lap);
      const gap = ra?.gap != null && rb?.gap != null ? rb.gap - ra.gap : null;
      return { lap, a: ra?.time ?? null, b: rb?.time ?? null, gap };
    });
  }, [a, b, history]);

  if (pinned.length === 0) return null;
  const tla = (n: string | undefined) => (n ? (drivers?.[n]?.Tla ?? n) : "");

  if (!a || !b) {
    return (
      <Panel title="Vergleich" className={className}>
        <div className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
          <Chip num={a!} tla={tla(a)} color={SERIES_A} onRemove={() => togglePin(a!)} />
          Wähle einen zweiten Fahrer (Fahrer anklicken → „Vergleichen“).
        </div>
      </Panel>
    );
  }

  const ia = ideal.find((l) => l.num === a);
  const ib = ideal.find((l) => l.num === b);
  const lastSectors = (n: string) =>
    [0, 1, 2].map((i) => {
      const s = lines?.[n]?.Sectors;
      const v = Array.isArray(s) ? s[i] : s?.[String(i)];
      return parseTime(v?.Value || v?.PreviousValue);
    });
  const lsa = lastSectors(a);
  const lsb = lastSectors(b);
  const times = data.flatMap((d) => [d.a ?? NaN, d.b ?? NaN]);
  const hasGap = meta.kind === "race" && data.some((d) => d.gap != null);

  return (
    <Panel
      title="Vergleich"
      className={className}
      right={
        <div className="flex gap-1.5">
          <Chip num={a} tla={tla(a)} color={SERIES_A} onRemove={() => togglePin(a)} />
          <Chip num={b} tla={tla(b)} color={SERIES_B} onRemove={() => togglePin(b)} />
        </div>
      }
    >
      <table className="w-full text-[12px]">
        <thead>
          <tr className="label-caps text-muted-foreground text-[10px]">
            <th className="px-3 py-1.5 text-left font-semibold">
              Δ {tla(b)} − {tla(a)}
            </th>
            <th className="px-2 py-1.5 text-right font-semibold">S1</th>
            <th className="px-2 py-1.5 text-right font-semibold">S2</th>
            <th className="px-2 py-1.5 text-right font-semibold">S3</th>
            <th className="px-3 py-1.5 text-right font-semibold">Runde</th>
          </tr>
        </thead>
        <tbody>
          <DeltaRow
            label="Beste"
            a={[...(ia?.sectors ?? []), ia?.best ?? null]}
            b={[...(ib?.sectors ?? []), ib?.best ?? null]}
          />
          <DeltaRow
            label="Letzte"
            a={[...lsa, parseTime(lines?.[a]?.LastLapTime?.Value)]}
            b={[...lsb, parseTime(lines?.[b]?.LastLapTime?.Value)]}
          />
        </tbody>
      </table>
      <p className="text-muted-foreground px-3 pt-1 text-[10px]">
        Negativ = {tla(b)} schneller. Beste = persönliche Bestsektoren bzw. -runde.
      </p>

      {data.length >= 2 && (
        <div className="flex flex-col gap-1 p-2">
          <h3 className="label-caps text-muted-foreground px-1 text-[10px]">Rundenzeiten</h3>
          <div className="h-40">
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="lap" {...axisProps} />
                <YAxis
                  domain={lapDomain(times)}
                  allowDataOverflow
                  width={46}
                  tickFormatter={formatAxisLap}
                  {...axisProps}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />
                <Line
                  dataKey="a"
                  name={tla(a)}
                  stroke={SERIES_A}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  dataKey="b"
                  name={tla(b)}
                  stroke={SERIES_B}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {hasGap && (
            <>
              <h3 className="label-caps text-muted-foreground px-1 pt-2 text-[10px]">
                Abstand {tla(b)} hinter {tla(a)} (s)
              </h3>
              <div className="h-32">
                <ResponsiveContainer>
                  <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="lap" {...axisProps} />
                    <YAxis width={54} tickFormatter={(v: number) => v.toFixed(1)} {...axisProps} />
                    <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
                    <Tooltip
                      content={<ChartTooltip format={(v) => formatDelta(v, 3)} />}
                      cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                    />
                    <Line
                      dataKey="gap"
                      name="Abstand"
                      stroke={SERIES_B}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}

function DeltaRow({ label, a, b }: { label: string; a: (number | null)[]; b: (number | null)[] }) {
  return (
    <tr className="border-border/40 border-t">
      <td className="text-muted-foreground px-3 py-1">{label}</td>
      {[0, 1, 2, 3].map((i) => {
        const va = a[i];
        const vb = b[i];
        const d = va != null && vb != null ? vb - va : null;
        return (
          <td
            key={i}
            className={cn(
              "font-timing py-1 text-right",
              i === 3 ? "px-3" : "px-2",
              d != null && d < 0 && "text-t-green",
              d != null && d > 0 && "text-t-red",
            )}
          >
            {d == null ? "—" : formatDelta(d)}
          </td>
        );
      })}
    </tr>
  );
}

function Chip({
  num,
  tla,
  color,
  onRemove,
}: {
  num: string;
  tla: string;
  color: string;
  onRemove: () => void;
}) {
  return (
    <span
      className="border-border flex items-center gap-1 rounded border py-0.5 pr-0.5 pl-1.5 text-xs"
      data-num={num}
    >
      <span className="h-3 w-[3px] rounded-full" style={{ background: color }} />
      <span className="font-display text-foreground font-semibold tracking-wide">{tla}</span>
      <button
        type="button"
        aria-label={`${tla} lösen`}
        onClick={onRemove}
        className="text-muted-foreground hover:text-foreground rounded p-0.5"
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
