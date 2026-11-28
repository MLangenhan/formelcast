import { Flag, Maximize, Minimize, Rows3, Rows4, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSessionMeta } from "@/hooks";
import { useSettings } from "@/store/settings";
import { useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";
import { ConnectionBadge } from "./ConnectionBadge";
import { DelayControl } from "./DelayControl";
import { LapOrClock, Weather } from "./SessionClock";
import { TrackStatusPill } from "./TrackStatus";

export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

function useFullscreen(): boolean {
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return fs;
}

export function Header() {
  const meta = useSessionMeta();
  const source = useTiming((s) => s.source);
  const compact = useSettings((s) => s.compact);
  const toggleCompact = useSettings((s) => s.toggleCompact);
  const openSync = useUi((s) => s.openSync);
  const openSettings = useUi((s) => s.setSettingsOpen);
  const fullscreen = useFullscreen();

  return (
    <header className="border-border bg-background/90 sticky top-0 z-30 border-b backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2">
        <Logo />
        {meta.meeting && (
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="label-caps truncate text-sm">{meta.meeting}</span>
            <span className="text-muted-foreground truncate text-xs">
              {meta.name}
              {meta.circuit && ` · ${meta.circuit}`}
            </span>
          </div>
        )}
        {source !== "none" && <TrackStatusPill />}
        <LapOrClock />
        <Weather />

        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
          <DelayControl />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" onClick={openSync} disabled={source === "none"}>
                <Flag /> Linie!
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Sync-Assistent: drücken, wenn im TV ein Fahrer über die Linie fährt.
            </TooltipContent>
          </Tooltip>
          <ConnectionBadge />
          <div className="flex items-center">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Kompakte Ansicht"
                  onClick={toggleCompact}
                >
                  {compact ? <Rows3 /> : <Rows4 />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {compact ? "Detaillierte Ansicht" : "Kompakte Ansicht"} (C)
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Vollbild"
                  onClick={toggleFullscreen}
                >
                  {fullscreen ? <Minimize /> : <Maximize />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Vollbild (F)</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Einstellungen"
                  onClick={() => openSettings(true)}
                >
                  <Settings />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Einstellungen</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </header>
  );
}
