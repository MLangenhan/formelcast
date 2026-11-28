import { Crosshair } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useNow } from "@/hooks";
import { delayFromEvent, SYNC_KIND_LABEL, type SyncKind } from "@/lib/syncEvents";
import { cn } from "@/lib/utils";
import { MAX_DELAY, useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

const FILTERS: { id: "all" | SyncKind; label: string }[] = [
  { id: "all", label: "Alle" },
  { id: "lap", label: "Ziellinie" },
  { id: "pit", label: "Box" },
  { id: "track", label: "Track-Status" },
  { id: "flag", label: "Flaggen" },
  { id: "session", label: "Session" },
  { id: "leader", label: "Führender" },
];

/** Pick the event that just happened on TV; the delay follows from its arrival time. */
export function SyncDialog() {
  const open = useUi((s) => s.syncOpen);
  const pressedAt = useUi((s) => s.syncPressedAt);
  const close = useUi((s) => s.closeSync);
  const openSync = useUi((s) => s.openSync);
  const drivers = useTiming((s) => s.view.feed.DriverList);
  const setDelay = useSettings((s) => s.setDelay);
  const delay = useSettings((s) => s.delay);
  const [filter, setFilter] = useState<"all" | SyncKind>("all");
  const now = useNow(500);

  const all = useMemo(
    () => (open && pressedAt ? engine.syncEventsBefore(pressedAt) : []),
    [open, pressedAt],
  );
  const events = all.filter((e) => filter === "all" || e.kind === filter).slice(0, 14);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crosshair className="text-primary size-4" /> Was ist im TV gerade passiert?
          </DialogTitle>
          <DialogDescription>
            Zeitpunkt gemerkt (vor {pressedAt ? ((now - pressedAt) / 1000).toFixed(0) : 0} s). Wähle
            das Ereignis, der Delay ergibt sich aus seiner Ankunftszeit im Feed.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs transition-colors",
                filter === f.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <ul className="flex max-h-[26rem] flex-col overflow-y-auto">
          {events.map((ev) => {
            const d = ev.num ? drivers?.[ev.num] : undefined;
            const proposed = delayFromEvent(ev, pressedAt ?? now, MAX_DELAY);
            const tooOld = (pressedAt ?? now) - ev.ts > MAX_DELAY * 1000;
            return (
              <li key={ev.id}>
                <button
                  type="button"
                  disabled={tooOld}
                  onClick={() => {
                    setDelay(proposed);
                    close();
                  }}
                  className="border-row-line hover:bg-primary/10 grid w-full grid-cols-[6.5rem_1fr_auto] items-center gap-3 border-b px-2 py-2 text-left transition-colors disabled:opacity-40"
                >
                  <span className="label-caps text-muted-foreground text-[10px]">
                    {SYNC_KIND_LABEL[ev.kind]}
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    {d && (
                      <>
                        <span
                          className="h-4 w-[3px] shrink-0 rounded-full"
                          style={{ background: `#${d.TeamColour ?? "888"}` }}
                        />
                        <span className="font-display font-bold tracking-wide">
                          {d.Tla ?? ev.num}
                        </span>
                      </>
                    )}
                    <span className={cn("truncate text-sm", ev.kind === "lap" && "font-timing")}>
                      {ev.text}
                    </span>
                    {ev.detail && (
                      <span className="text-muted-foreground text-xs">{ev.detail}</span>
                    )}
                  </span>
                  <span className="font-timing text-sm">→ {proposed.toFixed(1)} s</span>
                </button>
              </li>
            );
          })}
          {events.length === 0 && (
            <li className="text-muted-foreground p-4 text-center text-sm">
              Keine passenden Ereignisse in den letzten Minuten.
            </li>
          )}
        </ul>
        <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
          <span>
            Aktueller Delay:{" "}
            <span className="font-timing text-foreground">{delay.toFixed(1)} s</span>
          </span>
          <Button variant="ghost" size="sm" onClick={openSync}>
            Zeitpunkt neu setzen
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
