import { useIdealLaps, type IdealLap } from "@/hooks";
import { formatDelta, formatLap } from "@/lib/timing";
import { useUi } from "@/store/ui";
import { Panel } from "./Panel";

export function BestSectors({ className }: { className?: string }) {
  const laps = useIdealLaps();
  const select = useUi((s) => s.select);

  const holders = [0, 1, 2].map((i) => {
    let best: IdealLap | null = null;
    for (const l of laps) {
      const v = l.sectors[i];
      if (v != null && (best == null || v < (best.sectors[i] ?? Infinity))) best = l;
    }
    return best;
  });
  const overallIdeal = holders.every((h) => h)
    ? holders.reduce((a, h, i) => a + (h!.sectors[i] ?? 0), 0)
    : null;

  const ranked = laps
    .filter((l) => l.ideal != null)
    .sort((a, b) => (a.ideal ?? 0) - (b.ideal ?? 0))
    .slice(0, 8);

  return (
    <Panel title="Beste Sektoren" className={className}>
      <div className="grid grid-cols-3 gap-3 pb-1">
        {holders.map((h, i) => (
          <button
            key={i}
            type="button"
            onClick={() => h && select(h.num)}
            className="hover:bg-row-hover flex flex-col items-start gap-0.5 rounded-md py-1.5 text-left"
          >
            <span className="label-caps text-muted-foreground text-[10px]">S{i + 1}</span>
            <span className="font-timing text-t-purple text-lg leading-tight">
              {formatLap(h?.sectors[i])}
            </span>
            <span className="flex items-center gap-1.5 text-xs">
              {h && <span className="h-3 w-[3px] rounded-full" style={{ background: h.color }} />}
              <span className="font-display font-semibold tracking-wide">{h?.tla ?? "—"}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="text-muted-foreground pt-1 pb-1 text-[12px]">
        Theoretische Bestzeit{" "}
        <span className="font-timing text-foreground">{formatLap(overallIdeal)}</span>
      </div>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="label-caps text-muted-foreground text-[10px]">
            <th className="py-1 pr-2 text-left font-semibold">Fahrer</th>
            <th className="px-2 py-1 text-right font-semibold">Ideal</th>
            <th className="px-2 py-1 text-right font-semibold">Beste</th>
            <th className="py-1 pr-2 text-right font-semibold">Δ</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((l) => (
            <tr
              key={l.num}
              className="hover:bg-row-hover border-row-line cursor-pointer border-t"
              onClick={() => select(l.num)}
            >
              <td className="py-1 pr-2">
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-[3px] rounded-full" style={{ background: l.color }} />
                  <span className="font-display font-semibold tracking-wide">{l.tla}</span>
                </span>
              </td>
              <td className="font-timing px-2 py-1 text-right">{formatLap(l.ideal)}</td>
              <td className="font-timing text-muted-foreground px-2 py-1 text-right">
                {formatLap(l.best)}
              </td>
              <td className="font-timing text-muted-foreground py-1 pr-2 text-right">
                {l.best != null && l.ideal != null ? formatDelta(l.best - l.ideal) : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
