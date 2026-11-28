import { Pin, PinOff } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TyreIcon } from "@/components/Tyre";
import { useIdealLaps } from "@/components/panels/BestSectors";
import { formatLap } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";
import { LapChart } from "./LapChart";
import { StintTimeline } from "./StintTimeline";

export function DriverSheet() {
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  return (
    <Sheet open={selected != null} onOpenChange={(o) => !o && select(null)}>
      <SheetContent className="overflow-y-auto">
        {selected && <DriverDetail num={selected} />}
      </SheetContent>
    </Sheet>
  );
}

function DriverDetail({ num }: { num: string }) {
  const driver = useTiming((s) => s.view.feed.DriverList?.[num]);
  const line = useTiming((s) => s.view.feed.TimingData?.Lines?.[num]);
  const stints = useTiming((s) => s.view.feed.TimingAppData?.Lines?.[num]?.Stints);
  const totalLaps = useTiming((s) => s.view.feed.LapCount?.TotalLaps ?? null);
  const laps = useTiming((s) => s.view.history.laps[num]);
  const pinned = useUi((s) => s.pinned.includes(num));
  const pinCount = useUi((s) => s.pinned.length);
  const togglePin = useUi((s) => s.togglePin);
  const ideal = useIdealLaps().find((l) => l.num === num);
  const color = `#${driver?.TeamColour ?? "888888"}`;
  const list = useMemo(() => laps ?? [], [laps]);
  const bestSectors = [0, 1, 2].map((i) => Math.min(...list.map((l) => l.sectors[i] ?? Infinity)));

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-3">
          <span className="h-10 w-1.5 rounded-full" style={{ background: color }} />
          <div className="min-w-0">
            <SheetTitle className="flex items-baseline gap-2">
              {driver?.Tla ?? num}
              <span className="font-timing text-muted-foreground text-sm">#{num}</span>
              {line?.Position && (
                <span className="font-timing text-muted-foreground text-sm">P{line.Position}</span>
              )}
            </SheetTitle>
            <SheetDescription>
              {driver?.FullName ?? ""} · {driver?.TeamName ?? ""}
            </SheetDescription>
          </div>
          <Button
            variant={pinned ? "secondary" : "outline"}
            size="sm"
            className="mr-8 ml-auto"
            onClick={() => togglePin(num)}
            title={!pinned && pinCount >= 2 ? "Ersetzt den zuerst gepinnten Fahrer" : undefined}
          >
            {pinned ? <PinOff /> : <Pin />}
            {pinned ? "Lösen" : "Vergleichen"}
          </Button>
        </div>
      </SheetHeader>

      <div className="flex flex-col gap-6 px-5 pb-8">
        <dl className="border-border bg-border grid grid-cols-3 gap-px overflow-hidden rounded-md border text-sm">
          <Stat label="Beste Runde" value={line?.BestLapTime?.Value || formatLap(ideal?.best)} />
          <Stat label="Letzte Runde" value={line?.LastLapTime?.Value ?? ""} />
          <Stat label="Ideal" value={formatLap(ideal?.ideal)} />
        </dl>

        <section>
          <h3 className="label-caps text-muted-foreground mb-2 text-xs">Rundenzeiten</h3>
          <LapChart laps={list} />
          <p className="text-muted-foreground mt-1 flex gap-3 text-[11px]">
            <Legend cls="bg-t-purple" label="Gesamtbestzeit" />
            <Legend cls="bg-t-green" label="Persönliche Bestzeit" />
            <Legend cls="bg-t-pit" label="Boxenrunde" />
          </p>
        </section>

        <section>
          <h3 className="label-caps text-muted-foreground mb-2 text-xs">Reifen-Stints</h3>
          <StintTimeline stints={stints} totalLaps={totalLaps} />
        </section>

        <section>
          <h3 className="label-caps text-muted-foreground mb-2 text-xs">Runden & Sektoren</h3>
          <div className="border-border max-h-[22rem] overflow-y-auto rounded-md border">
            <table className="w-full text-[12px]">
              <thead className="bg-card sticky top-0">
                <tr className="label-caps text-muted-foreground text-[10px]">
                  <th className="px-2 py-1.5 text-left font-semibold">Rd.</th>
                  <th className="px-2 py-1.5 text-right font-semibold">S1</th>
                  <th className="px-2 py-1.5 text-right font-semibold">S2</th>
                  <th className="px-2 py-1.5 text-right font-semibold">S3</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Zeit</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Pos</th>
                  <th className="px-2 py-1.5 text-left font-semibold">Reifen</th>
                </tr>
              </thead>
              <tbody>
                {[...list].reverse().map((l) => (
                  <tr key={l.lap} className="border-border/40 border-t">
                    <td className="font-timing px-2 py-1">
                      {l.lap}
                      {(l.pitIn || l.pitOut) && (
                        <span className="label-caps text-muted-foreground ml-1 text-[9px]">
                          {l.pitIn ? "IN" : "OUT"}
                        </span>
                      )}
                    </td>
                    {l.sectors.map((s, i) => (
                      <td
                        key={i}
                        className={cn(
                          "font-timing px-2 py-1 text-right",
                          s != null && s === bestSectors[i] && "text-t-green",
                        )}
                      >
                        {formatLap(s)}
                      </td>
                    ))}
                    <td
                      className={cn(
                        "font-timing px-2 py-1 text-right",
                        l.overallBest ? "text-t-purple" : l.personalBest && "text-t-green",
                      )}
                    >
                      {formatLap(l.time)}
                    </td>
                    <td className="font-timing text-muted-foreground px-2 py-1 text-right">
                      {l.position ?? ""}
                    </td>
                    <td className="px-2 py-1">
                      {l.compound && (
                        <span className="flex items-center gap-1">
                          <TyreIcon compound={l.compound} size="sm" />
                          <span className="font-timing text-muted-foreground">
                            {l.tyreAge ?? ""}
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground p-4 text-center">
                      Noch keine abgeschlossenen Runden.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card px-3 py-2">
      <dt className="label-caps text-muted-foreground text-[10px]">{label}</dt>
      <dd className="font-timing text-base">{value || "—"}</dd>
    </div>
  );
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn("size-2 rounded-full", cls)} />
      {label}
    </span>
  );
}
