import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadRadarFrames, type RadarFrame } from "@/lib/weatherApi";

/** Dark base map + RainViewer radar loop around the circuit. */
export function RadarMap({ lat, lon }: { lat: number; lon: number }) {
  const el = useRef<HTMLDivElement>(null);
  const radar = useRef<L.TileLayer | null>(null);
  const [frames, setFrames] = useState<RadarFrame[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(
      [lat, lon],
      7,
    );
    // OpenStreetMap standard tiles (no key); darkened via CSS filter on the tile pane
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12,
      className: "osm-dark",
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Radar <a href="https://www.rainviewer.com/">RainViewer</a>',
    }).addTo(map);
    L.circleMarker([lat, lon], {
      radius: 6,
      color: "#fff",
      weight: 2,
      fillColor: "#b56cff",
      fillOpacity: 1,
    })
      .addTo(map)
      .bindTooltip("Strecke");
    radar.current = L.tileLayer("", {
      opacity: 0.75,
      maxNativeZoom: 7,
      maxZoom: 12,
      zIndex: 5,
    }).addTo(map);
    let alive = true;
    loadRadarFrames().then(
      (f) => {
        if (!alive) return;
        setFrames(f);
        setIndex(f.length - 1);
      },
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
      map.remove();
      radar.current = null;
    };
  }, [lat, lon]);

  useEffect(() => {
    const frame = frames[index];
    if (frame && radar.current) radar.current.setUrl(frame.url);
  }, [frames, index]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % frames.length), 700);
    return () => clearInterval(id);
  }, [playing, frames.length]);

  const frame = frames[index];
  return (
    <div className="flex flex-col gap-2">
      <div ref={el} className="bg-muted h-80 w-full overflow-hidden rounded-md" />
      <div className="text-muted-foreground flex items-center gap-3 text-xs">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? "Pause" : "Abspielen"}
        >
          {playing ? <Pause /> : <Play />}
        </Button>
        <input
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={index}
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
          className="flex-1 accent-[var(--primary)]"
          aria-label="Radar-Zeitpunkt"
        />
        <span className="font-timing w-28 text-right">
          {error
            ? "Radar nicht verfügbar"
            : frame
              ? new Date(frame.time).toLocaleTimeString("de-DE", {
                  hour: "2-digit",
                  minute: "2-digit",
                }) + " Uhr"
              : "lädt…"}
        </span>
      </div>
    </div>
  );
}
