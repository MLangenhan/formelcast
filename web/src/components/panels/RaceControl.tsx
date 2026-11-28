import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { toList } from "@/lib/merge";
import type { RaceControlMessage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";
import { Panel } from "./Panel";

function tone(m: RaceControlMessage): string {
  const flag = (m.Flag ?? "").toUpperCase();
  if (m.Category === "SafetyCar") return "bg-t-sc";
  if (flag === "RED") return "bg-t-red";
  if (flag.includes("YELLOW")) return "bg-t-yellow";
  if (flag === "GREEN" || flag === "CLEAR") return "bg-t-green";
  if (flag === "CHEQUERED") return "bg-foreground";
  if (flag === "BLUE") return "bg-tyre-wet";
  if (/INVESTIGATION|PENALTY|STEWARDS/i.test(m.Message ?? "")) return "bg-primary";
  return "bg-muted-foreground/50";
}

function time(utc: string | undefined): string {
  if (!utc) return "";
  const d = new Date(utc.endsWith("Z") ? utc : `${utc}Z`);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function RaceControl({ className }: { className?: string }) {
  const raw = useTiming((s) => s.view.feed.RaceControlMessages?.Messages);
  const messages = useMemo(
    () =>
      toList(raw)
        .map((m, i) => ({ ...m, id: i }))
        .reverse(),
    [raw],
  );
  return (
    <Panel
      title="Race Control"
      className={className}
      right={
        <span className="font-timing text-muted-foreground text-[11px]">{messages.length}</span>
      }
    >
      <div className="desk:max-h-none h-full max-h-[22rem] overflow-y-auto pr-1">
        <ul className="flex flex-col">
          <AnimatePresence initial={false}>
            {messages.map((m) => (
              <motion.li
                key={m.id}
                layout="position"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="border-row-line flex gap-2.5 border-b py-2 last:border-0"
              >
                <span className={cn("mt-1 h-3 w-1 shrink-0 rounded-full", tone(m))} />
                <div className="min-w-0 flex-1">
                  <div className="font-timing text-muted-foreground flex gap-2 text-[10px]">
                    <span>{time(m.Utc)}</span>
                    {m.Lap != null && <span>Rd. {m.Lap}</span>}
                    {m.Category && <span className="label-caps">{m.Category}</span>}
                  </div>
                  <p className="text-[14px] leading-snug">{m.Message}</p>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
          {messages.length === 0 && (
            <li className="text-muted-foreground p-4 text-sm">Noch keine Meldungen.</li>
          )}
        </ul>
      </div>
    </Panel>
  );
}
