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
    .slice(0, 10);

  return (
    <Panel title="Beste Sektoren" className={className}>
      <div className="border-border bg-border grid grid-cols-3 gap-px border-b">
        {holders.map((h, i) => (
          <button
            key={i}
            type="button"
            onClick={() => h && select(h.num)}
            className="bg-card hover:bg-accent/60 flex flex-col items-start gap-0.5 px-3 py-2 text-left"
          >
            <span className="label-caps text-muted-foreground text-[10px]">S{i + 1}</span>
            <span className="font-timing text-t-purple text-sm">{formatLap(h?.sectors[i])}</span>
            <span className="flex items-center gap-1.5 text-xs">
              {h && <span className="h-3 w-[3px] rounded-full" style={{ background: h.color }} />}
              <span className="font-display font-semibold tracking-wide">{h?.tla ?? "—"}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="text-muted-foreground px-3 pt-2 pb-1 text-[11px]">
        Theoretische Bestzeit{" "}
        <span className="font-timing text-foreground">{formatLap(overallIdeal)}</span>
      </div>
      <table className="w-full text-[12px]">
        <thead>
          <tr className="label-caps text-muted-foreground text-[10px]">
            <th className="px-3 py-1 text-left font-semibold">Fahrer</th>
            <th className="px-2 py-1 text-right font-semibold">Ideal</th>
            <th className="px-2 py-1 text-right font-semibold">Beste</th>
            <th className="px-3 py-1 text-right font-semibold">Δ</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((l) => (
            <tr
              key={l.num}
              className="border-border/40 hover:bg-accent/50 cursor-pointer border-t"
              onClick={() => select(l.num)}
            >
              <td className="px-3 py-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-[3px] rounded-full" style={{ background: l.color }} />
                  <span className="font-display font-semibold tracking-wide">{l.tla}</span>
                </span>
              </td>
              <td className="font-timing px-2 py-1 text-right">{formatLap(l.ideal)}</td>
              <td className="font-timing text-muted-foreground px-2 py-1 text-right">
                {formatLap(l.best)}
              </td>
              <td className="font-timing text-muted-foreground px-3 py-1 text-right">
                {l.best != null && l.ideal != null ? formatDelta(l.best - l.ideal) : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
