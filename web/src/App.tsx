import { AnimatePresence } from "motion/react";
import { lazy, Suspense, useEffect } from "react";
import { DemoBanner, EmptyState } from "@/components/EmptyState";
import { Header } from "@/components/header/Header";
import { TrackStatusBanner } from "@/components/header/TrackStatus";
import { BestSectors } from "@/components/panels/BestSectors";
import { RaceControl } from "@/components/panels/RaceControl";
import { SpeedTraps } from "@/components/panels/SpeedTraps";
import { SettingsDialog } from "@/components/SettingsDialog";
import { SyncDialog } from "@/components/SyncDialog";
import { SyncStrip } from "@/components/SyncStrip";
import { TimingTower } from "@/components/tower/TimingTower";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSessionMeta } from "@/hooks";
import { useShortcuts } from "@/shortcuts";
import { useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

// Charts, map and external data are only loaded when needed.
const DriverSheet = lazy(() =>
  import("@/components/driver/DriverSheet").then((m) => ({ default: m.DriverSheet })),
);
const Compare = lazy(() =>
  import("@/components/panels/Compare").then((m) => ({ default: m.Compare })),
);
const InfoSheet = lazy(() =>
  import("@/components/info/InfoSheet").then((m) => ({ default: m.InfoSheet })),
);

/** Apply style and font set to <html>. */
function useAppearance(): void {
  const theme = useSettings((s) => s.theme);
  const font = useSettings((s) => s.font);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.theme = theme;
    el.dataset.font = font;
    const bg = getComputedStyle(el).getPropertyValue("--background").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg || "#15181d");
  }, [theme, font]);
}

/** Tab title: session instead of branding. */
function useDocumentTitle(): void {
  const meta = useSessionMeta();
  useEffect(() => {
    document.title = meta.meeting
      ? `${meta.name} · ${meta.meeting.replace(/ Grand Prix$/, " GP")}`
      : "Live Timing";
  }, [meta.meeting, meta.name]);
}

export default function App() {
  useShortcuts();
  useAppearance();
  useDocumentTitle();
  const source = useTiming((s) => s.source);
  const everOpened = useTiming((s) => s.connection.everOpened);
  const syncMode = useSettings((s) => s.syncMode);
  const hasSelection = useUi((s) => s.selected != null);
  const hasPins = useUi((s) => s.pinned.length > 0);
  const infoOpen = useUi((s) => s.infoOpen);
  const showEmpty = source === "none" || (source === "relay" && !everOpened);
  useEffect(() => {
    if (useSettings.getState().autoConnect) engine.connectRelay();
  }, []);

  return (
    <TooltipProvider>
      <div className="desk:h-dvh desk:overflow-hidden flex min-h-full flex-col">
        <Header />
        {source === "demo" && <DemoBanner />}
        <TrackStatusBanner />
        <AnimatePresence initial={false}>{syncMode && !showEmpty && <SyncStrip />}</AnimatePresence>
        {showEmpty ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <EmptyState />
          </div>
        ) : (
          <main className="desk:min-h-0 desk:grid-cols-[minmax(0,1fr)_24rem] grid flex-1 gap-x-8 gap-y-6 px-5 pt-3 pb-3">
            <TimingTower />
            <aside className="desk:flex desk:min-h-0 desk:flex-col grid gap-6 md:grid-cols-2">
              {hasPins && (
                <Suspense fallback={null}>
                  <Compare className="desk:max-h-[50%] desk:shrink-0 overflow-y-auto md:col-span-2" />
                </Suspense>
              )}
              <RaceControl className="desk:flex-1" />
              <BestSectors className="desk:shrink-0" />
              <SpeedTraps className="desk:shrink-0" />
            </aside>
          </main>
        )}
        {hasSelection && (
          <Suspense fallback={null}>
            <DriverSheet />
          </Suspense>
        )}
        {infoOpen && (
          <Suspense fallback={null}>
            <InfoSheet />
          </Suspense>
        )}
        <SyncDialog />
        <SettingsDialog />
      </div>
    </TooltipProvider>
  );
}
