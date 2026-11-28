import { useMemo, useState } from "react";
import type { SpeedKey } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";
import { Panel } from "./Panel";

const KEYS: { key: SpeedKey; label: string }[] = [
  { key: "ST", label: "Speed Trap" },
  { key: "I1", label: "I1" },
  { key: "I2", label: "I2" },
  { key: "FL", label: "Ziel" },
];

export function SpeedTraps({ className }: { className?: string }) {
  const [key, setKey] = useState<SpeedKey>("ST");
  const stats = useTiming((s) => s.view.feed.TimingStats?.Lines);
  const drivers = useTiming((s) => s.view.feed.DriverList);
  const top = useMemo(() => {
    return Object.entries(stats ?? {})
      .map(([num, l]) => ({ num, value: Number(l?.BestSpeeds?.[key]?.Value) }))
      .filter((r) => Number.isFinite(r.value) && r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [stats, key]);
  const max = top[0]?.value ?? 1;
  const min = Math.min(...top.map((t) => t.value), max) - 5;

  return (
    <Panel
      title="Speed Traps"
      className={className}
      right={
        <div className="border-border flex rounded border p-0.5" role="tablist">
          {KEYS.map((k) => (
            <button
              key={k.key}
              type="button"
              role="tab"
              aria-selected={key === k.key}
              onClick={() => setKey(k.key)}
              className={cn(
                "label-caps rounded-sm px-1.5 py-0.5 text-[10px]",
                key === k.key
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {k.key}
            </button>
          ))}
        </div>
      }
    >
      <ol className="flex flex-col gap-1.5 py-1">
        {top.map((t, i) => {
          const d = drivers?.[t.num];
          return (
            <li
              key={t.num}
              className="grid grid-cols-[1.25rem_3rem_1fr_3.25rem] items-center gap-2 text-[12px]"
            >
              <span className="font-timing text-muted-foreground">{i + 1}</span>
              <span className="flex items-center gap-1.5">
                <span
                  className="h-3 w-[3px] rounded-full"
                  style={{ background: `#${d?.TeamColour ?? "888"}` }}
                />
                <span className="font-display font-semibold tracking-wide">{d?.Tla ?? t.num}</span>
              </span>
              <span className="bg-muted h-1.5 rounded-full">
                <span
                  className="bg-foreground/70 block h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${Math.max(4, ((t.value - min) / (max - min || 1)) * 100)}%` }}
                />
              </span>
              <span className="font-timing text-right">
                {t.value} <span className="text-muted-foreground text-[10px]">km/h</span>
              </span>
            </li>
          );
        })}
        {top.length === 0 && (
          <li className="text-muted-foreground text-sm">Noch keine Messwerte.</li>
        )}
      </ol>
      <p className="sr-only">{KEYS.find((k) => k.key === key)?.label}</p>
    </Panel>
  );
}
