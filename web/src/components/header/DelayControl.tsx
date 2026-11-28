import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { MAX_DELAY, useSettings } from "@/store/settings";
import { useTiming } from "@/store/timing";

export function DelayControl({ className }: { className?: string }) {
  const delay = useSettings((s) => s.delay);
  const setDelay = useSettings((s) => s.setDelay);
  const nudge = useSettings((s) => s.nudgeDelay);
  const [text, setText] = useState(delay.toFixed(1));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setText(delay.toFixed(1));
  }, [delay, editing]);

  const commit = () => {
    const n = Number(text.replace(",", "."));
    if (Number.isFinite(n)) setDelay(n);
    setEditing(false);
  };

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="label-caps text-muted-foreground text-[11px]">Delay</span>
      <Button variant="ghost" size="icon-sm" aria-label="Delay −1 s" onClick={() => nudge(-1)}>
        <Minus />
      </Button>
      <Slider
        className="w-24 xl:w-32"
        min={0}
        max={MAX_DELAY}
        step={0.5}
        value={[delay]}
        onValueChange={(v) => setDelay(v[0] ?? 0)}
        aria-label="Delay in Sekunden"
      />
      <Button variant="ghost" size="icon-sm" aria-label="Delay +1 s" onClick={() => nudge(1)}>
        <Plus />
      </Button>
      <div className="flex items-baseline">
        <input
          value={text}
          inputMode="decimal"
          aria-label="Delay in Sekunden"
          onFocus={() => setEditing(true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setEditing(false);
              setText(delay.toFixed(1));
            }
            e.stopPropagation();
          }}
          className="font-timing hover:border-border focus:border-ring w-12 rounded border border-transparent bg-transparent px-1 text-right text-sm outline-none"
        />
        <span className="text-muted-foreground text-xs">s</span>
      </div>
      <BufferIndicator />
    </div>
  );
}

function BufferIndicator() {
  const stats = useTiming((s) => s.stats);
  const source = useTiming((s) => s.source);
  if (source === "none") return null;
  const ahead = stats.aheadMs / 1000;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="font-timing text-muted-foreground hidden cursor-default flex-col text-[10px] leading-tight lg:flex">
          <span>
            Feed <span className="text-foreground">+{ahead.toFixed(1)} s</span>
          </span>
          <span>{stats.pending.toLocaleString("de-DE")} wartend</span>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        Der Feed ist dem Dashboard {ahead.toFixed(1)} s voraus. {stats.pending} Nachrichten warten
        auf ihre Anzeige, {stats.buffered} sind insgesamt gepuffert.
      </TooltipContent>
    </Tooltip>
  );
}
