import { AnimatePresence, motion } from "motion/react";
import { trackStatusInfo, type TrackStatusInfo } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";

const PILL: Record<TrackStatusInfo["tone"], string> = {
  green: "bg-t-green/15 text-t-green border-t-green/30",
  yellow: "bg-t-yellow/15 text-t-yellow border-t-yellow/40",
  sc: "bg-t-sc text-black border-t-sc",
  vsc: "bg-t-sc/80 text-black border-t-sc",
  red: "bg-t-red text-white border-t-red",
  neutral: "bg-muted text-muted-foreground border-border",
};

export function useTrackStatus(): TrackStatusInfo {
  const code = useTiming((s) => s.view.feed.TrackStatus?.Status);
  return trackStatusInfo(code);
}

export function TrackStatusPill() {
  const info = useTrackStatus();
  if (!info.code) return null;
  return (
    <motion.span
      key={info.code}
      initial={{ scale: 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className={cn(
        "label-caps flex items-center gap-1.5 rounded border px-2 py-1 text-xs leading-none",
        PILL[info.tone],
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full bg-current",
          info.tone !== "green" && info.tone !== "neutral" && "animate-pulse",
        )}
      />
      {info.label}
    </motion.span>
  );
}

/** Full-width banner for SC / VSC / red flag. */
export function TrackStatusBanner() {
  const info = useTrackStatus();
  const show = info.tone === "sc" || info.tone === "vsc" || info.tone === "red";
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key={info.code}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="overflow-hidden"
        >
          <div
            className={cn(
              "label-caps animate-banner flex items-center justify-center gap-3 py-1.5 text-sm tracking-[0.2em]",
              info.tone === "red" ? "text-white" : "text-black",
            )}
            style={{
              backgroundColor: info.tone === "red" ? "var(--t-red)" : "var(--t-sc)",
              backgroundImage:
                "repeating-linear-gradient(-45deg, rgba(0,0,0,0.10) 0 10px, transparent 10px 20px)",
              backgroundSize: "40px 40px",
            }}
          >
            {info.label}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
