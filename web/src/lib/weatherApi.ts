/** Radar frames (RainViewer) and short-term forecast (Open-Meteo), both keyless + CORS. */

export interface RadarFrame {
  time: number;
  url: string;
}

export async function loadRadarFrames(): Promise<RadarFrame[]> {
  const r = await fetch("https://api.rainviewer.com/public/weather-maps.json");
  if (!r.ok) throw new Error(`RainViewer ${r.status}`);
  const data = (await r.json()) as {
    host: string;
    radar?: { past?: { time: number; path: string }[] };
  };
  // 256px tiles, colour scheme 2 (universal blue), smoothed, snow shown
  return (data.radar?.past ?? []).map((f) => ({
    time: f.time * 1000,
    url: `${data.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,
  }));
}

export interface ForecastSlot {
  time: number;
  precipitation: number;
  probability: number | null;
}

export async function loadForecast(lat: number, lon: number): Promise<ForecastSlot[]> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    "&minutely_15=precipitation,precipitation_probability&forecast_minutely_15=12&timezone=UTC";
  const r = await fetch(url);
  if (!r.ok)
    throw new Error(
      r.status === 429 ? "Open-Meteo: Tageslimit erreicht" : `Open-Meteo ${r.status}`,
    );
  const d = (await r.json()) as {
    minutely_15?: {
      time: string[];
      precipitation?: number[];
      precipitation_probability?: (number | null)[];
    };
  };
  const m = d.minutely_15;
  if (!m) return [];
  return m.time.map((t, i) => ({
    time: Date.parse(`${t}Z`),
    precipitation: m.precipitation?.[i] ?? 0,
    probability: m.precipitation_probability?.[i] ?? null,
  }));
}
