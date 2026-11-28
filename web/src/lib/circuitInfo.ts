/**
 * Circuit history from the Jolpica F1 API (successor of the Ergast API).
 *
 * The live feed has no historic data, so the dashboard asks Jolpica directly
 * from the browser (CORS enabled, no key). Results are cached in localStorage.
 */

const API = "https://api.jolpi.ca/ergast/f1";
const TTL_MS = 12 * 3600 * 1000;

export interface CircuitRef {
  circuitId: string;
  name: string;
  locality: string;
  country: string;
  lat: number;
  lon: number;
  season: number;
  round: number;
  raceName: string;
}

export interface LapEntry {
  season: number;
  code: string;
  name: string;
  time: string;
  seconds: number;
}

export interface CircuitHistory {
  circuit: CircuitRef;
  /** pole lap per season (best of Q1/Q2/Q3 of the pole sitter), newest first */
  poles: LapEntry[];
  /** fastest race lap per season (Ergast has these from 2004), newest first */
  fastestLaps: LapEntry[];
}

interface ErgastRace {
  season: string;
  round: string;
  raceName: string;
  date: string;
  Circuit: {
    circuitId: string;
    circuitName: string;
    Location: { lat: string; long: string; locality: string; country: string };
  };
  QualifyingResults?: {
    Q1?: string;
    Q2?: string;
    Q3?: string;
    Driver: { code?: string; givenName: string; familyName: string };
  }[];
  Results?: {
    Driver: { code?: string; givenName: string; familyName: string };
    FastestLap?: { Time?: { time: string } };
  }[];
}

export function lapSeconds(value: string | undefined): number | null {
  if (!value) return null;
  const parts = value.split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { at, data } = JSON.parse(raw) as { at: number; data: T };
    return Date.now() - at < TTL_MS ? data : null;
  } catch {
    return null;
  }
}

function cacheSet(key: string, data: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* storage unavailable */
  }
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(`Jolpica ${r.status}`);
  return (await r.json()) as T;
}

type RaceTable = { MRData: { RaceTable: { Races: ErgastRace[] } } };

function toRef(r: ErgastRace): CircuitRef {
  return {
    circuitId: r.Circuit.circuitId,
    name: r.Circuit.circuitName,
    locality: r.Circuit.Location.locality,
    country: r.Circuit.Location.country,
    lat: Number(r.Circuit.Location.lat),
    lon: Number(r.Circuit.Location.long),
    season: Number(r.season),
    round: Number(r.round),
    raceName: r.raceName,
  };
}

/** Find the race weekend a session belongs to (by date, ±4 days). */
export function matchRace(races: ErgastRace[], sessionDate: Date): ErgastRace | null {
  let best: ErgastRace | null = null;
  let bestDiff = Infinity;
  for (const r of races) {
    const diff = Math.abs(Date.parse(`${r.date}T12:00:00Z`) - sessionDate.getTime());
    if (diff < bestDiff) {
      best = r;
      bestDiff = diff;
    }
  }
  return best && bestDiff <= 4 * 86400 * 1000 ? best : null;
}

export function parsePoles(races: ErgastRace[]): LapEntry[] {
  const out: LapEntry[] = [];
  for (const r of races) {
    const q = r.QualifyingResults?.[0];
    if (!q) continue;
    const times = [q.Q1, q.Q2, q.Q3]
      .map((t) => ({ t, s: lapSeconds(t) }))
      .filter((x) => x.s != null);
    if (!times.length) continue;
    const best = times.reduce((a, b) => (b.s! < a.s! ? b : a));
    out.push({
      season: Number(r.season),
      code: q.Driver.code ?? q.Driver.familyName.slice(0, 3).toUpperCase(),
      name: `${q.Driver.givenName} ${q.Driver.familyName}`,
      time: best.t!,
      seconds: best.s!,
    });
  }
  return out.sort((a, b) => b.season - a.season);
}

export function parseFastestLaps(races: ErgastRace[]): LapEntry[] {
  const out: LapEntry[] = [];
  for (const r of races) {
    const res = r.Results?.[0];
    const t = res?.FastestLap?.Time?.time;
    const s = lapSeconds(t);
    if (!res || !t || s == null) continue;
    out.push({
      season: Number(r.season),
      code: res.Driver.code ?? res.Driver.familyName.slice(0, 3).toUpperCase(),
      name: `${res.Driver.givenName} ${res.Driver.familyName}`,
      time: t,
      seconds: s,
    });
  }
  return out.sort((a, b) => b.season - a.season);
}

export async function loadCircuitHistory(sessionStart: string): Promise<CircuitHistory | null> {
  const date = new Date(sessionStart);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const key = `pitwall.circuit.${year}.${sessionStart.slice(0, 10)}`;
  const cached = cacheGet<CircuitHistory>(key);
  if (cached) return cached;

  const season = await getJson<RaceTable>(`/${year}/races.json?limit=40`);
  const race = matchRace(season.MRData.RaceTable.Races, date);
  if (!race) return null;
  const id = race.Circuit.circuitId;
  const [quali, fastest] = await Promise.all([
    getJson<RaceTable>(`/circuits/${id}/qualifying/1.json?limit=100`),
    getJson<RaceTable>(`/circuits/${id}/fastest/1/results.json?limit=100`),
  ]);
  const history: CircuitHistory = {
    circuit: toRef(race),
    poles: parsePoles(quali.MRData.RaceTable.Races),
    fastestLaps: parseFastestLaps(fastest.MRData.RaceTable.Races),
  };
  cacheSet(key, history);
  return history;
}

export type { ErgastRace };
