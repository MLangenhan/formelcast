import { Crosshair, Minus, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDisplayNow, useSessionMeta } from "@/hooks";
import { delayFromClock } from "@/lib/syncEvents";
import { formatClock, formatLap, parseClock } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { MAX_DELAY, useSettings } from "@/store/settings";
import { useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

/**
 * Sync mode: things that are easy to compare with the TV picture.
 *  - session clock (with delay applied) + "TV shows mm:ss" alignment
 *  - line crossings as they appear on the dashboard
 *  - "event happened on TV now" button and fine delay controls
 */
export function SyncStrip() {
  return (
    <motion.section
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="border-row-line overflow-hidden border-b"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-stretch gap-8 px-5 py-3">
        <ClockSync />
        <LineTicker />
        <EventControls />
      </div>
    </motion.section>
  );
}

function ClockSync() {
  const clock = useTiming((s) => s.view.feed.ExtrapolatedClock);
  const clockTs = useTiming((s) => s.view.clockTs);
  const meta = useSessionMeta();
  const setDelay = useSettings((s) => s.setDelay);
  const displayNow = useDisplayNow(100);
  const [tv, setTv] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const remaining = parseClock(clock?.Remaining);
  const running = !!clock?.Extrapolating && remaining != null && clockTs != null;
  const shown = running ? Math.max(0, remaining - (displayNow - clockTs) / 1000) : remaining;

  const apply = () => {
    const tvSecs = parseClock(
      tv.includes(":") ? (tv.split(":").length === 2 ? `00:${tv}` : tv) : `00:00:${tv}`,
    );
    if (!running || tvSecs == null || remaining == null || clockTs == null) {
      setMsg(running ? "Format: mm:ss" : "Die Uhr läuft gerade nicht.");
      return;
    }
    const d = delayFromClock(remaining, clockTs, tvSecs, Date.now());
    if (d < 0 || d > MAX_DELAY) {
      setMsg(`Ergebnis ${d.toFixed(1)} s liegt außerhalb 0–${MAX_DELAY} s.`);
      return;
    }
    setDelay(d);
    setMsg(`Delay auf ${d.toFixed(1)} s gesetzt.`);
    setTv("");
  };

  // TV clocks count down in whole seconds and show the ceiling
  const text = shown == null ? "--:--" : formatClock(Math.ceil(shown - 1e-6));

  return (
    <div className="flex items-center gap-5">
      <div className="flex flex-col">
        <span className="section-title">Session-Uhr</span>
        <span
          className={cn(
            "font-timing text-4xl leading-none tracking-tight",
            !running && "text-muted-foreground",
          )}
        >
          {text}
        </span>
        <span className="text-muted-foreground mt-1 text-[11px]">
          {running
            ? meta.kind === "race"
              ? "Zeitlimit des Rennens (nicht im TV)"
              : "sollte wie die TV-Uhr umspringen"
            : "steht"}
        </span>
      </div>
      <form
        className="flex w-44 flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label htmlFor="tv-clock" className="text-muted-foreground text-[11px]">
          TV-Uhr eintippen, <kbd className="font-timing">Enter</kbd> drücken, wenn sie umspringt
        </label>
        <input
          id="tv-clock"
          value={tv}
          onChange={(e) => setTv(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="mm:ss"
          inputMode="numeric"
          disabled={!running}
          className="font-timing border-input focus:border-ring h-8 rounded-md border bg-transparent px-2 text-lg outline-none disabled:opacity-40"
        />
        {msg && <span className="text-muted-foreground text-[11px]">{msg}</span>}
      </form>
    </div>
  );
}

function LineTicker() {
  const laps = useTiming((s) => s.view.history.laps);
  const drivers = useTiming((s) => s.view.feed.DriverList);
  const displayNow = useDisplayNow(250);
  const recent = useMemo(() => {
    const all = Object.entries(laps).flatMap(([num, list]) =>
      list.slice(-2).map((l) => ({ num, ...l })),
    );
    return all.sort((a, b) => b.ts - a.ts).slice(0, 6);
  }, [laps]);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="section-title">
        Über die Linie — sollte zeitgleich mit dem TV erscheinen
      </span>
      <div className="flex min-w-0 gap-2 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          {recent.map((l, i) => {
            const d = drivers?.[l.num];
            const age = Math.max(0, (displayNow - l.ts) / 1000);
            return (
              <motion.div
                key={`${l.num}-${l.lap}`}
                layout
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                className={cn(
                  "flex shrink-0 flex-col rounded-md px-3 py-1.5",
                  i === 0 && age < 3 ? "animate-flash-new" : "",
                  i === 0 ? "bg-row-hover" : "",
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-3.5 w-[3px] rounded-full"
                    style={{ background: `#${d?.TeamColour ?? "888"}` }}
                  />
                  <span className="font-display text-base leading-none font-bold">
                    {d?.Tla ?? l.num}
                  </span>
                  <span className="text-muted-foreground text-[11px]">R{l.lap}</span>
                </span>
                <span className="font-timing text-lg leading-tight">{formatLap(l.time)}</span>
                <span className="font-timing text-muted-foreground text-[11px]">
                  vor {age.toFixed(age < 10 ? 1 : 0)} s
                </span>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {recent.length === 0 && (
          <span className="text-muted-foreground text-sm">Noch keine Rundenzeiten.</span>
        )}
      </div>
    </div>
  );
}

function EventControls() {
  const openSync = useUi((s) => s.openSync);
  const nudge = useSettings((s) => s.nudgeDelay);
  const delay = useSettings((s) => s.delay);
  const step = (by: number, label: string) => (
    <Button variant="ghost" size="sm" className="font-timing h-7 px-2" onClick={() => nudge(by)}>
      {by < 0 ? <Minus className="size-3" /> : <Plus className="size-3" />}
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col items-end justify-between gap-2">
      <Button onClick={openSync} className="h-10">
        <Crosshair /> TV-Ereignis jetzt{" "}
        <kbd className="font-timing ml-1 rounded bg-black/20 px-1 text-[10px]">Leertaste</kbd>
      </Button>
      <div className="flex items-center gap-1">
        {step(-1, "1")}
        {step(-0.1, "0.1")}
        <span className="font-timing w-16 text-center text-lg">{delay.toFixed(1)} s</span>
        {step(0.1, "0.1")}
        {step(1, "1")}
      </div>
    </div>
  );
}
