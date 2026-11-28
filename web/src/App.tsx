import { useEffect } from "react";
import { DriverSheet } from "@/components/driver/DriverSheet";
import { Header } from "@/components/header/Header";
import { TrackStatusBanner } from "@/components/header/TrackStatus";
import { BestSectors } from "@/components/panels/BestSectors";
import { Compare } from "@/components/panels/Compare";
import { RaceControl } from "@/components/panels/RaceControl";
import { SpeedTraps } from "@/components/panels/SpeedTraps";
import { SyncDialog } from "@/components/SyncDialog";
import { TimingTower } from "@/components/tower/TimingTower";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useShortcuts } from "@/shortcuts";
import { useSettings } from "@/store/settings";
import { engine } from "@/store/timing";

export default function App() {
  useShortcuts();
  useEffect(() => {
    if (useSettings.getState().autoConnect) engine.connectRelay();
  }, []);

  return (
    <TooltipProvider>
      <div className="flex min-h-full flex-col">
        <Header />
        <TrackStatusBanner />
        <main className="grid flex-1 gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <TimingTower />
          <aside className="grid content-start gap-3 md:grid-cols-2 xl:grid-cols-1">
            <Compare className="md:col-span-2 xl:col-span-1" />
            <RaceControl />
            <BestSectors />
            <SpeedTraps />
          </aside>
        </main>
        <DriverSheet />
        <SyncDialog />
      </div>
    </TooltipProvider>
  );
}
