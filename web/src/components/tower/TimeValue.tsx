import { useChangeCounter } from "@/hooks";
import type { TimingColor } from "@/lib/timing";
import { cn } from "@/lib/utils";

const TEXT: Record<TimingColor, string> = {
  purple: "text-t-purple",
  green: "text-t-green",
  yellow: "text-t-yellow",
  none: "text-foreground",
};

/** A timing value coloured purple/green/yellow that glows briefly on a new best. */
export function TimeValue({
  value,
  color,
  stale,
  className,
}: {
  value: string;
  color: TimingColor;
  stale?: boolean;
  className?: string;
}) {
  const glow = color === "purple" || color === "green";
  const counter = useChangeCounter(value, glow);
  return (
    <span
      key={counter}
      className={cn(
        "font-timing -mx-1 rounded-sm px-1 transition-colors duration-500",
        stale ? "text-muted-foreground/60" : TEXT[color],
        counter > 0 && color === "purple" && "animate-glow-purple",
        counter > 0 && color === "green" && "animate-glow-green",
        className,
      )}
    >
      {value || <span className="text-muted-foreground/40">—</span>}
    </span>
  );
}
