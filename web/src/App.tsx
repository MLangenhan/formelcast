import { lazy, Suspense, useEffect } from "react";
import { DemoBanner, EmptyState } from "@/components/EmptyState";
import { Header } from "@/components/header/Header";
import { TrackStatusBanner } from "@/components/header/TrackStatus";
import { BestSectors } from "@/components/panels/BestSectors";
import { RaceControl } from "@/components/panels/RaceControl";
import { SpeedTraps } from "@/components/panels/SpeedTraps";
import { SettingsDialog } from "@/components/SettingsDialog";
import { SyncDialog } from "@/components/SyncDialog";
import { TimingTower } from "@/components/tower/TimingTower";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useShortcuts } from "@/shortcuts";
import { useUi } from "@/store/ui";
import { useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";

// Charts (Recharts) are only loaded when a driver is opened or pinned.
const DriverSheet = lazy(() =>
  import("@/components/driver/DriverSheet").then((m) => ({ default: m.DriverSheet })),
);
const Compare = lazy(() =>
  import("@/components/panels/Compare").then((m) => ({ default: m.Compare })),
);

export default function App() {
  useShortcuts();
  const source = useTiming((s) => s.source);
  const everOpened = useTiming((s) => s.connection.everOpened);
  const hasSelection = useUi((s) => s.selected != null);
  const hasPins = useUi((s) => s.pinned.length > 0);
  const showEmpty = source === "none" || (source === "relay" && !everOpened);
  useEffect(() => {
    if (useSettings.getState().autoConnect) engine.connectRelay();
  }, []);

  return (
    <TooltipProvider>
      <div className="flex min-h-full flex-col">
        <Header />
        {source === "demo" && <DemoBanner />}
        <TrackStatusBanner />
        {showEmpty ? (
          <EmptyState />
        ) : (
          <main className="grid flex-1 gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <TimingTower />
            <aside className="grid content-start gap-3 md:grid-cols-2 xl:grid-cols-1">
              {hasPins && (
                <Suspense fallback={null}>
                  <Compare className="md:col-span-2 xl:col-span-1" />
                </Suspense>
              )}
              <RaceControl />
              <BestSectors />
              <SpeedTraps />
            </aside>
          </main>
        )}
        {hasSelection && (
          <Suspense fallback={null}>
            <DriverSheet />
          </Suspense>
        )}
        <SyncDialog />
        <SettingsDialog />
      </div>
    </TooltipProvider>
  );
}
