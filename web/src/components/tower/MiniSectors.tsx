import { memo } from "react";
import type { SegmentColor } from "@/lib/timing";
import { cn } from "@/lib/utils";

const SEG_CLASS: Record<SegmentColor, string> = {
  purple: "bg-t-purple",
  green: "bg-t-green",
  yellow: "bg-t-yellow",
  pit: "bg-t-pit/60",
  other: "bg-t-other",
  none: "bg-t-none",
};

export const MiniSectors = memo(function MiniSectors({
  segments,
  compact = false,
}: {
  segments: SegmentColor[][];
  compact?: boolean;
}) {
  return (
    <div className="flex w-full items-center gap-1.5" aria-label="Minisektoren">
      {segments.map((sector, si) => (
        <div key={si} className="flex flex-1 gap-[2px]">
          {sector.map((c, i) => (
            <span
              key={i}
              className={cn(
                "flex-1 rounded-[1px] transition-colors duration-300",
                compact ? "h-1.5" : "h-2",
                SEG_CLASS[c],
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
});
