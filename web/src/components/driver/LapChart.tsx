import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { LapRecord } from "@/lib/view";
import { axisProps, formatAxisLap, gridProps, lapDomain, SERIES_A } from "./chartTheme";
import { ChartTooltip } from "./ChartTooltip";

interface Point {
  lap: number;
  time: number | null;
  pit: boolean;
  pb: boolean;
  ob: boolean;
}

function Dot(props: { cx?: number; cy?: number; payload?: Point }) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload) return null;
  if (payload.ob || payload.pb || payload.pit) {
    const fill = payload.ob ? "var(--t-purple)" : payload.pb ? "var(--t-green)" : "var(--t-pit)";
    return <circle cx={cx} cy={cy} r={4} fill={fill} stroke="var(--card)" strokeWidth={2} />;
  }
  return null;
}

export function LapChart({ laps }: { laps: LapRecord[] }) {
  const data: Point[] = laps.map((l) => ({
    lap: l.lap,
    time: l.time,
    pit: l.pitIn || l.pitOut,
    pb: l.personalBest,
    ob: l.overallBest,
  }));
  const domain = lapDomain(data.filter((d) => !d.pit).map((d) => d.time ?? NaN));
  if (data.length < 2) {
    return (
      <p className="text-muted-foreground py-10 text-center text-sm">
        Noch zu wenige Runden für ein Diagramm.
      </p>
    );
  }
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="lap" {...axisProps} />
          <YAxis
            domain={domain}
            allowDataOverflow
            width={46}
            tickFormatter={formatAxisLap}
            {...axisProps}
          />
          <Tooltip
            content={<ChartTooltip />}
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          />
          <Line
            type="monotone"
            dataKey="time"
            name="Rundenzeit"
            stroke={SERIES_A}
            strokeWidth={2}
            dot={<Dot />}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
