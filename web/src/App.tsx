import { useEffect } from "react";
import { Header } from "@/components/header/Header";
import { TrackStatusBanner } from "@/components/header/TrackStatus";
import { TimingTower } from "@/components/tower/TimingTower";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSettings } from "@/store/settings";
import { engine } from "@/store/timing";

export default function App() {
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
          <aside className="flex flex-col gap-3" />
        </main>
      </div>
    </TooltipProvider>
  );
}
