import {
  Crosshair,
  Map as MapIcon,
  Maximize,
  Minimize,
  Rows3,
  Rows4,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSessionMeta } from "@/hooks";
import { toggleFullscreen } from "@/lib/fullscreen";
import { cn } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";
import { ConnectionBadge } from "./ConnectionBadge";
import { DelayControl } from "./DelayControl";
import { LapOrClock, Weather } from "./SessionClock";
import { TrackStatusPill } from "./TrackStatus";

function useFullscreen(): boolean {
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return fs;
}

function IconButton({
  label,
  shortcut,
  active,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          className={cn(active && "bg-primary/15 text-primary hover:bg-primary/20")}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <kbd className="font-timing text-muted-foreground ml-2">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

export function Header() {
  const meta = useSessionMeta();
  const source = useTiming((s) => s.source);
  const compact = useSettings((s) => s.compact);
  const toggleCompact = useSettings((s) => s.toggleCompact);
  const syncMode = useSettings((s) => s.syncMode);
  const toggleSync = useSettings((s) => s.toggleSyncMode);
  const openSettings = useUi((s) => s.setSettingsOpen);
  const openInfo = useUi((s) => s.openInfo);
  const fullscreen = useFullscreen();
  const live = source !== "none";

  return (
    <header className="border-row-line relative z-30 border-b">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2.5">
        {meta.meeting ? (
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="label-caps truncate text-[15px]">{meta.meeting}</span>
            <span className="text-muted-foreground truncate text-xs">
              {meta.name}
              {meta.circuit && ` · ${meta.circuit}`}
            </span>
          </div>
        ) : (
          <span className="label-caps text-muted-foreground text-sm">Live Timing</span>
        )}
        {live && <TrackStatusPill />}
        <LapOrClock />
        <button
          type="button"
          onClick={() => openInfo("weather")}
          className="hover:bg-row-hover rounded-md px-1"
          title="Wetter (W)"
        >
          <Weather />
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <DelayControl />
          <Button
            variant={syncMode ? "default" : "outline"}
            size="sm"
            onClick={toggleSync}
            disabled={!live}
            aria-pressed={syncMode}
            title="Sync-Modus (S)"
          >
            <Crosshair /> Sync
          </Button>
          <ConnectionBadge />
          <div className="flex items-center">
            <IconButton label="Strecke & Rekorde" shortcut="I" onClick={() => openInfo("track")}>
              <MapIcon />
            </IconButton>
            <IconButton
              label={compact ? "Detaillierte Ansicht" : "Kompakte Ansicht"}
              shortcut="C"
              onClick={toggleCompact}
            >
              {compact ? <Rows3 /> : <Rows4 />}
            </IconButton>
            <IconButton label="Vollbild" shortcut="F" onClick={toggleFullscreen}>
              {fullscreen ? <Minimize /> : <Maximize />}
            </IconButton>
            <IconButton label="Einstellungen" onClick={() => openSettings(true)}>
              <Settings />
            </IconButton>
          </div>
        </div>
      </div>
    </header>
  );
}
