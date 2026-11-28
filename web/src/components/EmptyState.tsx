import { Play, RefreshCw, Settings, Timer } from "lucide-react";
import { motion } from "motion/react";
import { CodeLine } from "@/components/CodeLine";
import { Button } from "@/components/ui/button";
import { startDemo } from "@/demo";
import { useSettings } from "@/store/settings";
import { engine, useTiming } from "@/store/timing";
import { useUi } from "@/store/ui";

export function EmptyState() {
  const conn = useTiming((s) => s.connection);
  const source = useTiming((s) => s.source);
  const relayUrl = useSettings((s) => s.relayUrl);
  const openSettings = useUi((s) => s.setSettingsOpen);
  const isHttps = typeof location !== "undefined" && location.protocol === "https:";
  const trying = source === "relay";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 md:py-16"
    >
      <div className="flex flex-col gap-3">
        <span className="label-caps text-primary flex items-center gap-2 text-xs">
          <Timer className="size-4" /> Second Screen für Live-Timing
        </span>
        <h1 className="font-display text-4xl leading-none font-bold tracking-wide uppercase md:text-5xl">
          Kein Relay verbunden
        </h1>
        <p className="text-muted-foreground max-w-2xl">
          Pitwall bekommt seine Daten von einem kleinen Python-Relay, das während der Session auf
          deinem Rechner läuft. Starte es, und das Dashboard verbindet sich automatisch mit{" "}
          <code className="font-timing text-foreground">{relayUrl}</code>.
        </p>
        {trying && (
          <p className="font-timing text-muted-foreground text-xs">
            {conn.state === "connecting"
              ? `Verbinde… (Versuch ${conn.attempt})`
              : `Nicht erreichbar${conn.error ? ` (${conn.error})` : ""}. Nächster Versuch ${
                  conn.retryInMs ? `in ${Math.round(conn.retryInMs / 1000)} s` : "gleich"
                }.`}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={() => startDemo("race")}>
          <Play /> Demo starten: Rennen
        </Button>
        <Button size="lg" variant="secondary" onClick={() => startDemo("quali")}>
          <Play /> Demo: Qualifying
        </Button>
        <Button size="lg" variant="outline" onClick={() => engine.connectRelay()}>
          <RefreshCw /> Erneut verbinden
        </Button>
        <Button size="lg" variant="ghost" onClick={() => openSettings(true)}>
          <Settings /> Einstellungen
        </Button>
      </div>

      <section className="border-border bg-card/60 flex flex-col gap-3 rounded-lg border p-5">
        <h2 className="label-caps text-sm">Relay starten (PowerShell)</h2>
        <ol className="text-muted-foreground flex flex-col gap-3 text-sm">
          <li className="flex flex-col gap-1.5">
            Einmalig installieren, im Repo-Ordner:
            <CodeLine>
              {"cd relay; python -m venv .venv; .\\.venv\\Scripts\\Activate.ps1; pip install -e ."}
            </CodeLine>
          </li>
          <li className="flex flex-col gap-1.5">
            Am Rennwochenende, ca. 10 Minuten vor Session-Start:
            <CodeLine>{"python -m relay live"}</CodeLine>
          </li>
          <li className="flex flex-col gap-1.5">
            Ohne Rennen ausprobieren:
            <CodeLine>{"python -m relay --fake"}</CodeLine>
          </li>
        </ol>
      </section>

      <section className="text-muted-foreground grid gap-3 text-sm md:grid-cols-2">
        <div className="border-border rounded-lg border p-4">
          <h3 className="label-caps text-foreground mb-1.5 text-xs">Verbindung blockiert?</h3>
          {isHttps ? (
            <p>
              Diese Seite läuft über HTTPS und verbindet sich mit deinem Rechner. Chrome fragt dafür
              eventuell nach dem Zugriff aufs lokale Netzwerk. Erlaube ihn. Prüfe außerdem, ob die
              Domain dieser Seite im Relay erlaubt ist (
              <code className="font-timing text-foreground">--allow-origin</code> bzw.{" "}
              <code className="font-timing text-foreground">PITWALL_ALLOWED_ORIGINS</code>).
            </p>
          ) : (
            <p>
              Läuft das Relay auf einem anderen Port oder Rechner? Passe die Relay-URL in den
              Einstellungen an.
            </p>
          )}
        </div>
        <div className="border-border rounded-lg border p-4">
          <h3 className="label-caps text-foreground mb-1.5 text-xs">Fallback: lokal starten</h3>
          <p className="mb-2">
            Wenn der Browser die Verbindung von der gehosteten Seite verweigert, starte das
            Dashboard lokal:
          </p>
          <CodeLine>{"cd web; npm install; npm run dev"}</CodeLine>
        </div>
      </section>

      <p className="text-muted-foreground/70 text-xs">
        Inoffizielles Fanprojekt, nicht mit der Formel 1 verbunden. Der Demo-Modus nutzt
        ausschließlich synthetische Daten.
      </p>
    </motion.div>
  );
}

export function DemoBanner() {
  const label = useTiming((s) => s.demoLabel);
  return (
    <div className="border-primary/30 bg-primary/10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b px-4 py-1.5 text-xs">
      <span className="label-caps text-primary">Demo-Modus</span>
      <span className="text-muted-foreground">
        Synthetische Session ({label}), erfundene Fahrer und Teams.
      </span>
      <button
        type="button"
        className="text-foreground hover:text-primary underline underline-offset-2"
        onClick={() => engine.connectRelay()}
      >
        Mit Relay verbinden
      </button>
    </div>
  );
}
