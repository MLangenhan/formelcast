import { Play, Plug, Unplug } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { startDemo } from "@/demo";
import { DEFAULT_RELAY_URL, useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

const SHORTCUTS: [string, string][] = [
  ["← / →", "Delay −1 s / +1 s"],
  ["Shift + ← / →", "Delay −0,1 s / +0,1 s"],
  ["F", "Vollbild"],
  ["C", "Kompakte Ansicht"],
];

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen);
  const setOpen = useUi((s) => s.setSettingsOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>{open && <SettingsBody close={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  );
}

function SettingsBody({ close }: { close: () => void }) {
  const s = useSettings();
  const source = useTiming((st) => st.source);
  const [url, setUrl] = useState(s.relayUrl);
  const valid = /^wss?:\/\/.+/.test(url.trim());

  return (
    <>
      <DialogHeader>
        <DialogTitle>Einstellungen</DialogTitle>
        <DialogDescription>Werden in diesem Browser gespeichert.</DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor="relay-url">Relay-URL</Label>
        <div className="flex gap-2">
          <Input
            id="relay-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={DEFAULT_RELAY_URL}
            className="font-timing"
            aria-invalid={!valid}
          />
          <Button
            disabled={!valid}
            onClick={() => {
              s.setRelayUrl(url);
              engine.connectRelay(url.trim());
              close();
            }}
          >
            <Plug /> Verbinden
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          Standard: <code className="font-timing">{DEFAULT_RELAY_URL}</code>. Muss mit{" "}
          <code>ws://</code> oder <code>wss://</code> beginnen.
        </p>
      </div>

      <label className="flex items-center justify-between gap-3 text-sm">
        Beim Öffnen automatisch mit dem Relay verbinden
        <Switch checked={s.autoConnect} onCheckedChange={s.setAutoConnect} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        Kompakte Ansicht
        <Switch checked={s.compact} onCheckedChange={s.setCompact} />
      </label>

      <Separator />

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            startDemo("race");
            close();
          }}
        >
          <Play /> Demo: Rennen
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            startDemo("quali");
            close();
          }}
        >
          <Play /> Demo: Qualifying
        </Button>
        {source !== "none" && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              engine.disconnect();
              close();
            }}
          >
            <Unplug /> Trennen
          </Button>
        )}
      </div>

      <Separator />

      <div>
        <h3 className="label-caps text-muted-foreground mb-2 text-xs">Tastenkürzel</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {SHORTCUTS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="font-timing border-border bg-muted rounded border px-1.5 py-0.5 text-xs">
                  {k}
                </kbd>
              </dt>
              <dd className="text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
