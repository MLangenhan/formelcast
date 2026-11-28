import { useEffect } from "react";
import { toggleFullscreen } from "@/components/header/Header";
import { useSettings } from "@/store/settings";

/** ←/→ delay ±1 s (Shift: ±0.1 s), F fullscreen, C compact view. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = useSettings.getState();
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
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
