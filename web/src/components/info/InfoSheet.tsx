import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useUi, type InfoTab } from "@/store/ui";
import { TrackTab } from "./TrackTab";
import { WeatherTab } from "./WeatherTab";

const TABS: { id: InfoTab; label: string }[] = [
  { id: "track", label: "Strecke & Rekorde" },
  { id: "weather", label: "Wetter" },
];

export function InfoSheet() {
  const open = useUi((s) => s.infoOpen);
  const tab = useUi((s) => s.infoTab);
  const openInfo = useUi((s) => s.openInfo);
  const close = useUi((s) => s.closeInfo);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent
        className="overflow-y-auto sm:max-w-3xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <SheetHeader>
          <SheetTitle className="sr-only">Strecke und Wetter</SheetTitle>
          <SheetDescription className="sr-only">
            Rekorde, Pole-Zeiten der Vorjahre und Wetter
          </SheetDescription>
          <div className="border-row-line flex gap-6 border-b" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                onClick={() => openInfo(t.id)}
                className={cn(
                  "label-caps -mb-px border-b-2 pb-2 text-sm transition-colors",
                  tab === t.id
                    ? "border-primary text-foreground"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </SheetHeader>
        <div className="px-5 pb-8">{tab === "track" ? <TrackTab /> : <WeatherTab />}</div>
      </SheetContent>
    </Sheet>
  );
}
