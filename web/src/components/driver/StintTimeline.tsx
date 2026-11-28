import { TyreIcon } from "@/components/Tyre";
import { compoundInfo } from "@/lib/tyres";
import { toList } from "@/lib/merge";
import type { Stint } from "@/lib/types";
import { cn } from "@/lib/utils";

const BAR: Record<string, string> = {
  S: "bg-tyre-soft",
  M: "bg-tyre-medium",
  H: "bg-tyre-hard",
  I: "bg-tyre-inter",
  W: "bg-tyre-wet",
};

export function StintTimeline({
  stints,
  totalLaps,
}: {
  stints: Stint[] | Record<string, Stint> | undefined;
  totalLaps: number | null;
}) {
  const list = toList(stints);
  if (list.length === 0) return <p className="text-muted-foreground text-sm">Keine Reifendaten.</p>;
  const items = list.map((s, i) => {
    const laps = Math.max(0, (s.TotalLaps ?? 0) - (s.StartLaps ?? 0));
    const from =
      1 +
      list
        .slice(0, i)
        .reduce((acc, p) => acc + Math.max(0, (p.TotalLaps ?? 0) - (p.StartLaps ?? 0)), 0);
    return { s, from, laps };
  });
  const driven = items.reduce((acc, it) => acc + it.laps, 0);
  const total = Math.max(totalLaps ?? 0, driven, 1);
  return (
    <div className="flex flex-col gap-2">
      <div className="bg-muted/50 flex h-6 w-full gap-[2px] overflow-hidden rounded-sm">
        {items.map(({ s, laps }, i) => {
          const letter = compoundInfo(s.Compound).letter;
          return (
            <div
              key={i}
              className={cn("h-full min-w-1 opacity-85", BAR[letter] ?? "bg-muted-foreground")}
              style={{ width: `${(Math.max(laps, 0.5) / total) * 100}%` }}
              title={`${compoundInfo(s.Compound).label}: ${laps} Runden`}
            />
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {items.map(({ s, from, laps }, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <TyreIcon compound={s.Compound} size="sm" />
            <span className="font-timing text-muted-foreground">
              Rd. {from}–{from + Math.max(laps, 1) - 1} · {laps} Rd.
              {String(s.New).toLowerCase() === "true" ? " · neu" : " · gebraucht"}
              {s.StartLaps ? ` (+${s.StartLaps})` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
