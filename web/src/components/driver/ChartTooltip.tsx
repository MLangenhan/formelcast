import { formatLap } from "@/lib/timing";

interface Item {
  name?: string | number;
  value?: number | string | null;
  color?: string;
  dataKey?: string | number;
}

export function ChartTooltip({
  active,
  payload,
  label,
  format = (v) => formatLap(v),
}: {
  active?: boolean;
  payload?: readonly Item[];
  label?: string | number;
  format?: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="border-border bg-popover rounded-md border px-2.5 py-1.5 text-xs shadow-lg">
      <div className="label-caps text-muted-foreground mb-1 text-[10px]">Runde {label}</div>
      {payload.map((p) =>
        p.value == null ? null : (
          <div key={String(p.dataKey)} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            <span className="text-muted-foreground">{p.name}</span>
            <span className="font-timing ml-auto pl-3">{format(Number(p.value))}</span>
          </div>
        ),
      )}
    </div>
  );
}
