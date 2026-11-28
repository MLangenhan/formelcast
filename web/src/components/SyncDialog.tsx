import { Flag } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useNow } from "@/hooks";
import { delayFromLapEvent } from "@/lib/lapEvents";
import { MAX_DELAY, useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

export function SyncDialog() {
  const open = useUi((s) => s.syncOpen);
  const pressedAt = useUi((s) => s.syncPressedAt);
  const close = useUi((s) => s.closeSync);
  const openSync = useUi((s) => s.openSync);
  const drivers = useTiming((s) => s.view.feed.DriverList);
  const setDelay = useSettings((s) => s.setDelay);
  const delay = useSettings((s) => s.delay);
  const now = useNow(500);

  const events = useMemo(
    () => (open && pressedAt ? engine.lapEventsBefore(pressedAt).slice(0, 12) : []),
    [open, pressedAt],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="text-primary size-4" /> Sync-Assistent
          </DialogTitle>
          <DialogDescription>
            Gedrückt vor {pressedAt ? ((now - pressedAt) / 1000).toFixed(0) : 0} s. Wer ist im TV
            gerade über die Linie gefahren? Der Delay wird aus dem Empfangszeitpunkt seiner letzten
            Rundenzeit berechnet.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-1">
          {events.map((ev) => {
            const d = drivers?.[ev.num];
            const proposed = delayFromLapEvent(ev, pressedAt ?? now, MAX_DELAY);
            const tooOld = (pressedAt ?? now) - ev.ts > MAX_DELAY * 1000;
            return (
              <li key={ev.num}>
                <button
                  type="button"
                  disabled={tooOld}
                  onClick={() => {
                    setDelay(proposed);
                    close();
                  }}
                  className="border-border hover:border-primary hover:bg-primary/10 grid w-full grid-cols-[4.5rem_1fr_auto] items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-40"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="h-4 w-[3px] rounded-full"
                      style={{ background: `#${d?.TeamColour ?? "888"}` }}
                    />
                    <span className="font-display text-base font-bold tracking-wide">
                      {d?.Tla ?? ev.num}
                    </span>
                  </span>
                  <span className="font-timing text-muted-foreground text-sm">
                    {ev.value}
                    {ev.lap != null && <span className="ml-2 text-xs">Rd. {ev.lap}</span>}
                  </span>
                  <span className="font-timing text-sm">→ {proposed.toFixed(1)} s</span>
                </button>
              </li>
            );
          })}
          {events.length === 0 && (
            <li className="border-border text-muted-foreground rounded-md border border-dashed p-4 text-center text-sm">
              In den letzten Minuten sind keine Rundenzeiten eingegangen.
            </li>
          )}
        </ul>
        <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
          <span>
            Aktueller Delay:{" "}
            <span className="font-timing text-foreground">{delay.toFixed(1)} s</span>
          </span>
          <Button variant="ghost" size="sm" onClick={openSync}>
            Neu stoppen
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
