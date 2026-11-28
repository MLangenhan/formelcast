import { useEffect } from "react";
import { toggleFullscreen } from "@/lib/fullscreen";
import { useSettings } from "@/store/settings";
import { useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

/**
 * ←/→ delay ±1 s (Shift ±0.1 s) · F fullscreen · C compact · S sync mode ·
 * Space (in sync mode) TV event now · I circuit info · W weather
 */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = useSettings.getState();
      const ui = useUi.getState();
      const live = useTiming.getState().source !== "none";
      switch (e.key) {
        case "ArrowLeft":
          s.nudgeDelay(e.shiftKey ? -0.1 : -1);
          e.preventDefault();
          break;
        case "ArrowRight":
          s.nudgeDelay(e.shiftKey ? 0.1 : 1);
          e.preventDefault();
          break;
        case "f":
        case "F":
          toggleFullscreen();
          break;
        case "c":
        case "C":
          s.toggleCompact();
          break;
        case "s":
        case "S":
          if (live) s.toggleSyncMode();
          break;
        case " ":
          if (s.syncMode && live && !ui.syncOpen) {
            ui.openSync();
            e.preventDefault();
          }
          break;
        case "i":
        case "I":
          ui.openInfo("track");
          break;
        case "w":
        case "W":
          ui.openInfo("weather");
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
