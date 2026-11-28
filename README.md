# Pitwall – F1 Live-Timing-Dashboard (Second Screen)

Ein animiertes Web-Dashboard, das während einer F1-Session parallel zur TV-Übertragung läuft. Es zeigt, was die
TV-Grafik nicht zeigt: Sektorzeiten, Minisektoren, Abstände und Reifen von **allen** Fahrern gleichzeitig, und es
läuft dank einstellbarem Delay **synchron zum TV-Bild**.

- **`web/`**: Vite + React 19 + TypeScript (strict), Tailwind CSS v4, shadcn/ui (Radix), Framer Motion, Recharts,
  Zustand. Wird über GitHub Actions auf GitHub Pages veröffentlicht.
- **`relay/`**: Python-Relay, das während der Session lokal läuft. Es verbindet sich mit dem F1-Live-Timing-Feed,
  zeichnet auf und reicht die Daten per WebSocket an das Dashboard weiter.

> Inoffizielles Fanprojekt, nur für den privaten Gebrauch, nicht mit der Formel 1 verbunden. Keine offiziellen
> Logos, Schriften oder Team-Logos. Das Repo enthält **keine** aufgezeichneten F1-Daten: `relay/recordings/` ist in
> `.gitignore`, Fake- und Demo-Modus erzeugen ausschließlich synthetische Daten mit erfundenen Fahrern und Teams.

## Architektur

```
livetiming.formula1.com (SignalR Core, wss://…/signalrcore)
        │
        ▼
  relay/  (Python, lokal)
  - verbindet sich mit dem Feed (wie FastF1), Reconnect mit Backoff
  - .z-Topics dekomprimieren (base64 + raw deflate)
  - Snapshot + Diffs per Deep-Merge zum aktuellen State zusammenführen
  - jede Nachricht als JSON-Zeile aufzeichnen: {"ts", "topic", "data"}
  - per WebSocket an das Frontend (ws://localhost:8765)
  - Replay von Aufzeichnungen, Fake-Session, Archiv-Download
        │
        ▼
  web/  (React, auf GitHub Pages oder lokal)
  - Nachrichten mit Empfangszeit puffern
  - nur anwenden, was älter ist als (jetzt − Delay)
  - Dashboard rendern
```

Der Browser verbindet sich nie direkt mit dem F1-Feed; das übernimmt immer das Relay.

### Relay ↔ Dashboard-Protokoll

Ein neuer Client bekommt der Reihe nach:

1. `hello`: Modus (`live`/`replay`/`fake`) und Uhrzeit des Relays (für den Uhrenabgleich)
2. `snapshot`: State vor dem ersten Backlog-Eintrag
3. `backlog` (in Blöcken): alle bisherigen Nachrichten der Session (`--backlog full`, Standard) bzw. die der
   letzten N Minuten
4. `ready`, danach der Live-Stream als `msg` plus alle 5 s ein `status`

Dadurch zeigt ein Neuladen mitten in der Session sofort den vollständigen Stand, inklusive Rundenhistorie, und der
eingestellte Delay greift ohne Wartezeit.

### Delay-Puffer

`web/src/lib/delayBuffer.ts` hält einen Basis-State und alle Nachrichten der letzten ~130 s. Rückt der Cutoff
(`jetzt − Delay`) vor, werden Nachrichten inkrementell angewendet. Wird der Delay vergrößert, baut der Puffer den
State aus der Basis neu auf. Beide Wege nutzen denselben reinen Reducer, sodass der angezeigte State immer exakt
„alle Nachrichten bis zum Cutoff“ entspricht. Beim Verstellen gehen keine Daten verloren, und es entstehen keine
inkonsistenten Zwischenstände. Das ist mit Tests abgesichert.

## Datenquelle: F1 Live Timing

Die Implementierung folgt dem Verbindungsablauf von **FastF1 3.9** (`fastf1/livetiming/client.py`), spricht das
SignalR-Core-JSON-Protokoll aber direkt über `websockets` (asyncio-nativ, nutzt HTTPS-Proxys):

- `POST /signalrcore/negotiate?negotiateVersion=1` liefert das `connectionToken` (plus Load-Balancer-Cookies),
  danach folgt die WebSocket-Verbindung zu `wss://livetiming.formula1.com/signalrcore?id=…` mit dem
  JSON-Handshake.
- `Subscribe` mit der Topic-Liste. Das Ergebnis der Invocation ist der Snapshot `{topic: data}`, danach folgen
  `feed`-Nachrichten `[topic, data, timestamp]`. Ohne Login getestet: Das Live-Timing funktioniert (Quali Katar
  2026). Das statische Archiv (`archive`) verlangt inzwischen einen F1-Login (HTTP 401), siehe `--auth`.
- Abonnierte Topics: `Heartbeat`, `DriverList`, `TimingData`, `TimingAppData`, `TimingStats`, `SessionInfo`,
  `SessionStatus`, `SessionData`, `TrackStatus`, `LapCount`, `ExtrapolatedClock`, `RaceControlMessages`,
  `WeatherData`. Mit `--telemetry` kommen `CarData.z` und `Position.z` hinzu; dafür ist ein F1-TV-Login nötig.
- Optionaler Login über FastF1s Account-Code: `pip install -e ".[auth]"`, dazu `--auth` bzw. `PITWALL_F1_AUTH=1`
  und `F1_USERNAME`/`F1_PASSWORD` in `relay/.env`. Der Token wird als Bearer-Header mitgeschickt. FastF1 weist
  darauf hin, dass ohne Login manche Sessions nur teilweise Daten liefern. Falls das Live-Timing leer bleibt,
  probiere `--auth`.

Merge-Regeln (Relay und Frontend identisch): Objekte werden rekursiv gemerged. Objekte mit Index-Keys
(`{"0": …, "2": …}`) aktualisieren Array-Elemente. Arrays und Skalare ersetzen den alten Wert. `_deleted` entfernt
Keys (defensiv).

**Farben:** Sektor- und Rundenzeiten kommen aus `OverallFastest` (lila) bzw. `PersonalFastest` (grün), sonst gelb.
Für Minisektoren gelten die Status-Codes 2048 = gelb, 2049 = grün, 2051 = lila, 2064 = Boxengasse, 0 = noch nicht
gefahren. Diese Codes stammen aus der Community-Doku, FastF1 wertet `Segments` nicht aus. Unbekannte Codes werden
neutral grau dargestellt. Track-Status: 1 grün, 2 gelb, 4 SC, 5 rot, 6 VSC, 7 VSC endet.

## Features

- **Delay-Sync:** Slider 0–120 s, ±1 s, direkte Eingabe, Tastenkürzel. Der Wert wird in `localStorage` gespeichert.
  Eine Anzeige zeigt, wie weit der Feed voraus ist und wie viele Nachrichten warten.
- **Sync-Assistent („Linie!“):** Drücken, wenn im TV ein Fahrer seine Runde beendet, und den Fahrer wählen. Der
  Delay ergibt sich aus dem Empfangszeitpunkt seiner letzten Rundenzeit.
- **Timing Tower:** Position, Teamfarbe + Kürzel, Gap, Interval, letzte und beste Runde, S1–S3, Minisektoren,
  Reifen (Mischung, Alter, neu/gebraucht), Stopps und Status (BOX/OUT/DNF/STOP/ELIM). Bei Positionswechseln
  animieren die Zeilen, neue Bestzeiten bekommen einen kurzen Glow. Es gibt eine kompakte und eine detaillierte
  Ansicht; auf Tablet-Breite werden Spalten automatisch ausgeblendet.
- **Qualifying:** Gap zur Pole, Ausscheide-Zone für Q1/Q2, Hinweis „Push“ für Fahrer auf einer schnellen Runde
  (Heuristik: Mehrheit der Minisektoren grün/lila).
- **Kopfzeile:** Session und Strecke, Track-Status (SC/VSC/Rot zusätzlich als animiertes Banner), Runde X/Y bzw.
  hochgerechnete Restzeit (berücksichtigt den Delay), Wetter, Verbindungsstatus.
- **Panels:** Race Control, beste Sektoren mit theoretischer Bestzeit pro Fahrer, Speed Traps (ST/I1/I2/FL).
- **Fahrer-Detail:** Rundenzeitverlauf, alle Sektorzeiten pro Runde, Reifen-Stints. Bis zu zwei Fahrer lassen sich
  zum direkten Vergleich pinnen: Deltas pro Sektor, Rundenzeiten und Abstandsverlauf.
- **Leerzustand und Demo:** Ohne Relay erklärt die Seite, wie man es startet. „Demo starten“ spielt eine im Browser
  generierte Session ab (Rennen oder Qualifying).
- **Tastenkürzel:** `←`/`→` Delay ±1 s (mit Shift ±0,1 s), `F` Vollbild, `C` kompakte Ansicht.

## Projektstruktur

```
relay/
  relay/      __main__.py (CLI), client.py (Live), hub.py (State/Backlog/Recorder), server.py (WebSocket),
              state.py (Deep-Merge), codec.py (.z), player.py, replay.py, archive.py, fake.py, timeparse.py
  recordings/ Aufzeichnungen (git-ignoriert)
  tests/      pytest
web/
  src/lib/        Typen, Deep-Merge, Delay-Puffer, View-Reducer, Relay-Client, Ableitungen, Helfer
  src/store/      Zustand-Stores (Timing-Engine, Settings, UI)
  src/components/ TimingTower, Header, Panels, DriverSheet, SyncDialog, EmptyState, ui/ (shadcn)
  src/demo/       synthetischer Session-Generator (TypeScript-Port von relay/fake.py)
```

## Benutzung

Alle Befehle für **Windows PowerShell**, ausgeführt im Repo-Ordner. Voraussetzungen: Python 3.13 und Node.js 22.

### Schnellstart (Windows)

Im Repo-Root liegen `start-pitwall.cmd` und `start-pitwall.ps1`. **Doppelklick auf `start-pitwall.cmd`** genügt: Beim
ersten Mal wird die Python-Umgebung angelegt, danach startet das Relay im Live-Modus und das Dashboard öffnet sich im
Browser. Beenden mit `Strg+C` bzw. Fenster schließen.

Varianten aus PowerShell im Repo-Ordner:

```powershell
.\start-pitwall.cmd -Fake
```

```powershell
.\start-pitwall.cmd -Replay 20261128-185618-live.jsonl -Speed 4 -Start 10m
```

```powershell
.\start-pitwall.cmd -Local
```

`-Local` startet das Dashboard zusätzlich lokal (`npm run dev`) und öffnet `http://localhost:5173`. `-NoBrowser`
öffnet keinen Browser. Die manuellen Schritte stehen in den folgenden Abschnitten.

### Relay installieren

```powershell
cd relay
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e .
```

Falls PowerShell das Aktivierungsskript blockiert, einmalig erlauben:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Optional: Entwickler-Werkzeuge und F1-TV-Login.

```powershell
pip install -e ".[dev]"
pip install -e ".[auth]"
```

Konfiguration (erlaubte Origins, Port, Login) über `relay\.env`:

```powershell
Copy-Item .env.example .env
notepad .env
```

### Relay starten

In jedem neuen Terminal zuerst `cd relay` und `.\.venv\Scripts\Activate.ps1`, dann:

```powershell
python -m relay live
```

```powershell
python -m relay --fake
```

```powershell
python -m relay fake --session quali --speed 4
```

```powershell
python -m relay replay recordings\20260301-150000-live.jsonl
```

```powershell
python -m relay replay 20260301-150000-live.jsonl --speed 4 --start 35m
```

Eine vergangene Session aus dem F1-Archiv als Aufzeichnung laden (z. B. zum Testen mit echten Daten). Das Archiv
verlangt inzwischen einen F1-Account, also mit `[auth]`-Extra und Zugangsdaten in `relay\.env`:

```powershell
python -m relay archive 2025
```

```powershell
python -m relay archive 2025 Monza Race --auth
```

Weitere Optionen: `--port`, `--allow-origin https://meine-seite.example` (mehrfach möglich, `*` als Wildcard),
`--backlog 10m`, `--no-record`, `--loop` (Replay und Fake), `--auth`, `--telemetry`. `replay` liest auch
Aufzeichnungen, die mit FastF1 (`python -m fastf1.livetiming save`) erstellt wurden. Alle Optionen zeigt:

```powershell
python -m relay live --help
```

### Frontend lokal starten

```powershell
cd web
npm install
npm run dev
```

Danach <http://localhost:5173> öffnen. Weitere Skripte: `npm test`, `npm run lint`, `npm run typecheck`,
`npm run format`, `npm run build`, `npm run check` (alles außer Build).

Tests und Checks des Relays (mit aktivierter venv, nach `pip install -e ".[dev]"`):

```powershell
pytest
```

```powershell
ruff check .; ruff format --check .; mypy
```

### Auf GitHub Pages veröffentlichen

Die Seite wird über `.github/workflows/pages.yml` gebaut und unter
<https://mlangenhan.github.io/formelcast/> veröffentlicht.

1. Einmalig auf GitHub im Repo: **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
2. Fertig. Jeder Push auf `main`, der `web/` ändert, baut und deployt die Seite automatisch. Manuell anstoßen geht
   über **Actions → Deploy to GitHub Pages → Run workflow**.

Der Origin `https://mlangenhan.github.io` ist im Relay bereits standardmäßig erlaubt. Für einen anderen Host (z. B.
einen Fork oder Vercel) den Origin in `relay\.env` eintragen:

```
PITWALL_ALLOWED_ORIGINS=https://andere-domain.example
```

Alternativ funktioniert auch Vercel (Root Directory `web`, Einstellungen in `web/vercel.json`).

Die HTTPS-Seite verbindet sich mit `ws://localhost:8765`. Chrome und Firefox behandeln `localhost` als sicheren
Kontext. Chrome fragt eventuell nach der Berechtigung für den Zugriff aufs lokale Netzwerk; die muss erlaubt
werden. Klappt es trotzdem nicht, das Dashboard lokal mit `npm run dev` starten. Die Relay-URL lässt sich in den
Einstellungen (Zahnrad) ändern.

### Workflow am Rennwochenende

1. Etwa **10 Minuten vor Session-Start** `start-pitwall.cmd` doppelklicken (oder manuell:
   `cd relay`, `.\.venv\Scripts\Activate.ps1`, `python -m relay live`).

2. Dashboard öffnen (<https://mlangenhan.github.io/formelcast/> oder <http://localhost:5173>). Es verbindet sich automatisch, der Status oben rechts
   zeigt **Live**.
3. **Mit dem TV abgleichen:** Sobald im TV ein Fahrer über die Ziellinie fährt, sofort auf **„Linie!“** klicken und
   den Fahrer wählen. Den Delay danach bei Bedarf mit `←`/`→` feinjustieren (Shift für 0,1 s).
4. Nach der Session das Relay mit `Ctrl+C` beenden. Die Aufzeichnung liegt in `relay\recordings\` und lässt sich
   später mit `python -m relay replay …` erneut abspielen.

## Rechtliches

Inoffizielles Fanprojekt, nur für den privaten Gebrauch. Nicht mit der Formel 1, der FIA oder einem Team
verbunden. „F1“, „Formula 1“ und verwandte Marken gehören ihren Inhabern. Das Relay läuft ausschließlich lokal, und
das Repo enthält keine aufgezeichneten F1-Daten.
