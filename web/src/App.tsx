import { useEffect } from "react";
import { DriverSheet } from "@/components/driver/DriverSheet";
import { DemoBanner, EmptyState } from "@/components/EmptyState";
import { Header } from "@/components/header/Header";
import { TrackStatusBanner } from "@/components/header/TrackStatus";
import { BestSectors } from "@/components/panels/BestSectors";
import { Compare } from "@/components/panels/Compare";
import { RaceControl } from "@/components/panels/RaceControl";
import { SpeedTraps } from "@/components/panels/SpeedTraps";
import { SettingsDialog } from "@/components/SettingsDialog";
import { SyncDialog } from "@/components/SyncDialog";
import { TimingTower } from "@/components/tower/TimingTower";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useShortcuts } from "@/shortcuts";
import { useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";

export default function App() {
  useShortcuts();
  const source = useTiming((s) => s.source);
  const everOpened = useTiming((s) => s.connection.everOpened);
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
              <Compare className="md:col-span-2 xl:col-span-1" />
              <RaceControl />
              <BestSectors />
              <SpeedTraps />
            </aside>
          </main>
        )}
        <DriverSheet />
        <SyncDialog />
        <SettingsDialog />
      </div>
    </TooltipProvider>
  );
}
