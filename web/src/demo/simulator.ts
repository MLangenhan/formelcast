/**
 * Synthetic F1 session for the in-browser demo mode.
 *
 * TypeScript port of relay/relay/fake.py: an event-driven simulation that
 * emits messages shaped like the real live timing feed (snapshot, then diffs).
 * All drivers, teams and the circuit are invented.
 */

// --- static data -------------------------------------------------------------

const TEAMS: [name: string, colour: string, pace: number][] = [
  ["Aurora Racing", "3A86FF", 0.0],
  ["Vortex GP", "FF5D73", 0.12],
  ["Halcyon Motorsport", "2EC4B6", 0.2],
  ["Kestrel Works", "FFB703", 0.28],
  ["Nordlicht Racing", "9B5DE5", 0.42],
  ["Basalt Engineering", "8D99AE", 0.55],
  ["Solenne Corse", "E63946", 0.63],
  ["Tidewater Racing", "06D6A0", 0.74],
  ["Ironbark GP", "F77F00", 0.86],
  ["Lumen Racing", "4CC9F0", 0.97],
  ["Cobalt Dynamics", "4361EE", 1.1],
];

const DRIVERS: [num: number, first: string, last: string, tla: string, team: number][] = [
  [3, "Elias", "Brandt", "BRA", 0],
  [17, "Mateo", "Ruiz", "RUI", 0],
  [8, "Noah", "Lindqvist", "LIN", 1],
  [21, "Aiko", "Tanaka", "TAN", 1],
  [5, "Luca", "Ferrante", "FER", 2],
  [33, "Jonas", "Weller", "WEL", 2],
  [12, "Theo", "Marchetti", "MAR", 3],
  [47, "Ravi", "Desai", "DES", 3],
  [9, "Oskar", "Halvorsen", "HAL", 4],
  [26, "Felix", "Navarro", "NAV", 4],
  [14, "Samuel", "Okafor", "OKA", 5],
  [61, "Henri", "Dubois", "DUB", 5],
  [7, "Kai", "Moreau", "MOR", 6],
  [19, "Leon", "Kowalski", "KOW", 6],
  [2, "Adrian", "Silva", "SIL", 7],
  [40, "Ivo", "Petrov", "PET", 7],
  [11, "Milan", "Horvat", "HOR", 8],
  [28, "Ethan", "Callahan", "CAL", 8],
  [6, "Nico", "Varga", "VAR", 9],
  [52, "Tomas", "Rinaldi", "RIN", 9],
  [24, "Yuki", "Saarinen", "SAA", 10],
  [88, "Diego", "Alvarez", "ALV", 10],
];

const SECTOR_BASE = [29.4, 34.1, 26.8];
const SEGMENTS = [7, 9, 8];
const SPEED_POINTS: Record<string, [sector: number, seg: number, base: number]> = {
  I1: [0, 3, 284],
  I2: [1, 5, 262],
  ST: [2, 2, 318],
};
const FL_SPEED = 296;
const COMPOUNDS: Record<string, [offset: number, deg: number]> = {
  SOFT: [-0.65, 0.085],
  MEDIUM: [0, 0.055],
  HARD: [0.35, 0.035],
};
const SEG_YELLOW = 2048;
const SEG_GREEN = 2049;
const SEG_PURPLE = 2051;
const SEG_PIT = 2064;

type Json = Record<string, unknown>;
export type SessionType = "race" | "quali";
export interface SimEvent {
  t: number;
  topic: string;
  data: unknown;
}

// --- formatting -----------------------------------------------------------------

export const fmtLap = (t: number) => {
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(3).padStart(6, "0")}`;
};
const fmtSector = (t: number) => (t >= 60 ? fmtLap(t) : t.toFixed(3));
const fmtGap = (t: number) => `+${t.toFixed(3)}`;
const fmtClock = (t: number) => {
  const s = Math.max(0, Math.floor(t));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

// --- rng ------------------------------------------------------------------------

class Rng {
  private s: number;
  private spare: number | null = null;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  random(): number {
    // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(a: number, b: number): number {
    return a + (b - a) * this.random();
  }
  int(a: number, b: number): number {
    return Math.floor(this.uniform(a, b + 1));
  }
  gauss(mu: number, sigma: number): number {
    if (this.spare != null) {
      const v = this.spare;
      this.spare = null;
      return mu + sigma * v;
    }
    const u = Math.max(1e-12, this.random());
    const v = this.random();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * v);
    return mu + sigma * r * Math.cos(2 * Math.PI * v);
  }
  choice<T>(items: T[]): T {
    return items[Math.floor(this.random() * items.length)]!;
  }
  sample<T>(items: T[], n: number): T[] {
    const copy = items.slice();
    const out: T[] = [];
    while (out.length < n && copy.length)
      out.push(copy.splice(Math.floor(this.random() * copy.length), 1)[0]!);
    return out;
  }
}

// --- heap -----------------------------------------------------------------------

class Heap {
  private items: [number, number, () => void][] = [];
  private seq = 0;
  push(t: number, fn: () => void) {
    const item: [number, number, () => void] = [t, this.seq++, fn];
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(a[p]!, a[i]!)) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): [number, number, () => void] | undefined {
    const a = this.items;
    if (!a.length) return undefined;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l]!, a[m]!)) m = l;
        if (r < a.length && this.less(a[r]!, a[m]!)) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
  private less(x: [number, number, unknown], y: [number, number, unknown]) {
    return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
  }
}

// --- model ------------------------------------------------------------------------

interface Car {
  idx: number;
  num: string;
  tla: string;
  team: number;
  skill: number;
  speedBonus: number;
  grid: number;
  compound: string;
  tyreAge: number;
  tyreNew: boolean;
  stint: number;
  stopsPlanned: [number, string][];
  laps: number;
  sector: number;
  seg: number;
  lapStart: number;
  sectorStart: number;
  sectorEnd: number;
  segEnds: number[];
  lapTarget: number;
  lapSectors: number[];
  cross: number[];
  bestLap: number | null;
  pbSectors: (number | null)[];
  pbSegments: (number | null)[][];
  bestSpeeds: Record<string, number>;
  position: number;
  pitLap: boolean;
  inPit: boolean;
  pitOut: boolean;
  pitStops: number;
  retired: boolean;
  finished: boolean;
  mode: "garage" | "out" | "push" | "in";
  runs: number[];
  pushLeft: number;
  partBest: (number | null)[];
  knockedOut: boolean;
  outOrder: number;
}

export interface SimOptions {
  session?: SessionType;
  laps?: number;
  seed?: number;
  startUtc?: number;
  qualiParts?: [number, number, number];
  qualiBreaks?: [number, number];
}

export class Simulator {
  readonly session: SessionType;
  readonly totalLaps: number;
  private rng: Rng;
  private startUtc: number;
  private now = 0;
  private heap = new Heap();
  private out: { topic: string; data: unknown }[] = [];
  private trackStatus = "1";
  private scCount = 0;
  private vscCount = 0;
  private leaderLap = 0;
  private chequered = false;
  private done = false;
  private retiredCount = 0;
  private scInLap = 0;
  private overallSectors: ([number, string] | null)[] = [null, null, null];
  private overallSegments: (number | null)[][] = SEGMENTS.map((n) =>
    Array<number | null>(n).fill(null),
  );
  private overallLap: [number, string] | null = null;
  private segWeights: number[][];
  private weather: { air: number; track: number; hum: number; wind: number; dir: number };
  private rcCount = 0;
  private part = 1;
  private partEnd = 0;
  private readonly noEntries = [22, 16, 10];
  private readonly qualiParts: [number, number, number];
  private readonly qualiBreaks: [number, number];
  private cars: Car[];
  private order: Car[];

  constructor(opts: SimOptions = {}) {
    this.session = opts.session ?? "race";
    this.totalLaps = opts.laps ?? 50;
    this.rng = new Rng(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.startUtc = opts.startUtc ?? Date.now();
    this.qualiParts = opts.qualiParts ?? [18 * 60, 15 * 60, 12 * 60];
    this.qualiBreaks = opts.qualiBreaks ?? [7 * 60, 8 * 60];
    const rng = this.rng;
    this.segWeights = SEGMENTS.map((n) => {
      const w = Array.from({ length: n }, () => rng.uniform(0.7, 1.3));
      const sum = w.reduce((a, b) => a + b, 0);
      return w.map((x) => x / sum);
    });
    this.weather = {
      air: rng.uniform(19, 27),
      track: rng.uniform(30, 44),
      hum: rng.uniform(40, 65),
      wind: rng.uniform(0.5, 3.5),
      dir: rng.uniform(0, 359),
    };
    this.cars = DRIVERS.map(([num, , , tla, team], idx) => ({
      idx,
      num: String(num),
      tla,
      team,
      skill: TEAMS[team]![2] + rng.uniform(-0.15, 0.25),
      speedBonus: rng.uniform(-5, 5) - TEAMS[team]![2] * 3,
      grid: 0,
      compound: "MEDIUM",
      tyreAge: 0,
      tyreNew: true,
      stint: 0,
      stopsPlanned: [],
      laps: 0,
      sector: 0,
      seg: 0,
      lapStart: 0,
      sectorStart: 0,
      sectorEnd: 0,
      segEnds: [],
      lapTarget: 90,
      lapSectors: [0, 0, 0],
      cross: [],
      bestLap: null,
      pbSectors: [null, null, null],
      pbSegments: SEGMENTS.map((n) => Array<number | null>(n).fill(null)),
      bestSpeeds: {},
      position: 0,
      pitLap: false,
      inPit: false,
      pitOut: false,
      pitStops: 0,
      retired: false,
      finished: false,
      mode: "garage",
      runs: [],
      pushLeft: 0,
      partBest: [null, null, null],
      knockedOut: false,
      outOrder: 0,
    }));
    const keyed = this.cars.map((c) => ({ c, k: c.skill + rng.uniform(-0.35, 0.35) }));
    keyed.sort((a, b) => a.k - b.k);
    keyed.forEach(({ c }, i) => {
      c.grid = i + 1;
      c.position = i + 1;
    });
    this.order = keyed.map(({ c }) => c);
  }

  // --- infrastructure ---

  private emit(topic: string, data: unknown) {
    this.out.push({ topic, data });
  }
  private at(t: number, fn: () => void) {
    this.heap.push(t, fn);
  }
  private utc(t = this.now): string {
    return new Date(this.startUtc + t * 1000).toISOString();
  }
  private line(c: Car, data: Json) {
    this.emit("TimingData", { Lines: { [c.num]: data } });
  }

  *events(): Generator<SimEvent> {
    this.initSession();
    for (const o of this.out) yield { t: 0, ...o };
    this.out = [];
    while (this.heap.size && !this.done) {
      const [t, , fn] = this.heap.pop()!;
      this.now = t;
      fn();
      for (const o of this.out) yield { t, ...o };
      this.out = [];
    }
  }

  // --- snapshot ---

  private initSession() {
    const isRace = this.session === "race";
    this.emit("SessionInfo", {
      Meeting: {
        Key: 9001,
        Name: "Pitwall Demo Grand Prix",
        OfficialName: "Pitwall Demo Grand Prix (synthetic)",
        Location: "Testring Nord",
        Country: { Key: 0, Code: "XX", Name: "Nowhere" },
        Circuit: { Key: 0, ShortName: "Testring" },
      },
      Key: isRace ? 9001 : 9000,
      Type: isRace ? "Race" : "Qualifying",
      Name: isRace ? "Race" : "Qualifying",
      StartDate: this.utc(0).slice(0, 19),
      EndDate: this.utc(7200).slice(0, 19),
      GmtOffset: "00:00:00",
      Path: "synthetic/",
    });
    const dl: Json = {};
    for (const c of this.cars) {
      const [, first, last] = DRIVERS[c.idx]!;
      dl[c.num] = {
        RacingNumber: c.num,
        BroadcastName: `${first[0]} ${last.toUpperCase()}`,
        FullName: `${first} ${last.toUpperCase()}`,
        Tla: c.tla,
        Line: c.position,
        TeamName: TEAMS[c.team]![0],
        TeamColour: TEAMS[c.team]![1],
        FirstName: first,
        LastName: last,
        Reference: `SYNTH${c.num}`,
        CountryCode: "XXX",
      };
    }
    this.emit("DriverList", dl);

    const lines: Json = {};
    for (const c of this.cars) {
      const entry: Json = {
        Line: c.position,
        Position: String(c.position),
        ShowPosition: true,
        RacingNumber: c.num,
        Retired: false,
        InPit: !isRace,
        PitOut: false,
        Stopped: false,
        Status: 0,
        NumberOfLaps: 0,
        NumberOfPitStops: 0,
        Sectors: SEGMENTS.map((n) => ({
          Stopped: false,
          Value: "",
          PreviousValue: "",
          Status: 0,
          OverallFastest: false,
          PersonalFastest: false,
          Segments: Array.from({ length: n }, () => ({ Status: 0 })),
        })),
        Speeds: Object.fromEntries(
          ["I1", "I2", "FL", "ST"].map((k) => [
            k,
            { Value: "", Status: 0, OverallFastest: false, PersonalFastest: false },
          ]),
        ),
        BestLapTime: { Value: "" },
        LastLapTime: { Value: "", Status: 0, OverallFastest: false, PersonalFastest: false },
      };
      if (isRace) {
        entry.GapToLeader = "";
        entry.IntervalToPositionAhead = { Value: "", Catching: false };
      } else {
        entry.KnockedOut = false;
        entry.Cutoff = false;
        entry.BestLapTimes = [{ Value: "" }, { Value: "" }, { Value: "" }];
        entry.Stats = [0, 1, 2].map(() => ({ TimeDiffToFastest: "", TimeDiffToPositionAhead: "" }));
      }
      lines[c.num] = entry;
    }
    const timing: Json = { Lines: lines, Withheld: false };
    if (!isRace)
      Object.assign(timing, {
        SessionPart: 1,
        NoEntries: this.noEntries,
        CutOffTime: "",
        CutOffPercentage: "",
      });
    this.emit("TimingData", timing);

    const rng = this.rng;
    const appLines: Json = {};
    for (const c of this.cars) {
      let stints: Json[] = [];
      if (isRace) {
        c.compound = rng.choice(["MEDIUM", "MEDIUM", "MEDIUM", "SOFT", "HARD"]);
        const second = c.compound !== "HARD" ? "HARD" : "MEDIUM";
        c.stopsPlanned = [[rng.int(14, 24), second]];
        if (rng.random() < 0.35) {
          c.stopsPlanned = [
            [rng.int(11, 17), "MEDIUM"],
            [rng.int(30, 38), rng.random() < 0.5 ? "SOFT" : "HARD"],
          ];
        }
        c.stopsPlanned = c.stopsPlanned.filter(([lap]) => lap < this.totalLaps - 2);
        stints = [this.stintEntry(c)];
      } else {
        c.compound = "SOFT";
      }
      appLines[c.num] = {
        RacingNumber: c.num,
        Line: c.position,
        GridPos: isRace ? String(c.grid) : "",
        Stints: stints,
      };
    }
    this.emit("TimingAppData", { Lines: appLines });
    this.emit("TimingStats", {
      Withheld: false,
      SessionType: isRace ? "Race" : "Qualifying",
      Lines: Object.fromEntries(
        this.cars.map((c) => [
          c.num,
          {
            Line: c.position,
            RacingNumber: c.num,
            PersonalBestLapTime: { Value: "" },
            BestSectors: [{ Value: "" }, { Value: "" }, { Value: "" }],
            BestSpeeds: Object.fromEntries(["I1", "I2", "FL", "ST"].map((k) => [k, { Value: "" }])),
          },
        ]),
      ),
    });
    this.emit("TrackStatus", { Status: "1", Message: "AllClear" });
    this.emit("SessionStatus", { Status: "Started" });
    this.emit("RaceControlMessages", { Messages: [] });
    this.emitWeather();
    if (isRace) {
      this.emit("LapCount", { CurrentLap: 1, TotalLaps: this.totalLaps });
      this.emit("ExtrapolatedClock", {
        Utc: this.utc(0),
        Remaining: "02:00:00",
        Extrapolating: true,
      });
      this.rc("Flag", "GREEN LIGHT - PIT EXIT OPEN", { Flag: "GREEN", Scope: "Track" });
      for (const c of this.cars) {
        this.planLap(c, true);
        this.planSector(c, 0);
      }
    } else {
      this.startPart(1);
    }
    this.at(60, () => this.weatherTick());
    this.at(rng.uniform(60, 240), () => this.randomIncident());
  }

  private stintEntry(c: Car): Json {
    return {
      LapFlags: 0,
      Compound: c.compound,
      New: c.tyreNew ? "true" : "false",
      TyresNotChanged: "0",
      TotalLaps: c.tyreAge,
      StartLaps: c.tyreAge,
    };
  }

  // --- race control / weather ---

  private rc(category: string, message: string, extra: Json = {}) {
    const msg: Json = {
      Utc: this.utc().slice(0, 19),
      Category: category,
      Message: message,
      ...extra,
    };
    if (this.session === "race") msg.Lap = Math.max(1, this.leaderLap + 1);
    this.emit("RaceControlMessages", { Messages: { [String(this.rcCount++)]: msg } });
  }

  private emitWeather() {
    const w = this.weather;
    this.emit("WeatherData", {
      AirTemp: w.air.toFixed(1),
      Humidity: w.hum.toFixed(1),
      Pressure: "1013.2",
      Rainfall: "0",
      TrackTemp: w.track.toFixed(1),
      WindDirection: String(Math.floor(w.dir)),
      WindSpeed: w.wind.toFixed(1),
    });
  }

  private weatherTick() {
    const w = this.weather;
    const r = this.rng;
    w.air += r.uniform(-0.15, 0.15);
    w.track += r.uniform(-0.4, 0.4);
    w.hum = Math.min(95, Math.max(20, w.hum + r.uniform(-0.6, 0.6)));
    w.wind = Math.max(0, w.wind + r.uniform(-0.3, 0.3));
    w.dir = (w.dir + r.uniform(-8, 8) + 360) % 360;
    this.emitWeather();
    this.at(this.now + 60, () => this.weatherTick());
  }

  private setTrack(status: string, message: string) {
    this.trackStatus = status;
    this.emit("TrackStatus", { Status: status, Message: message });
  }

  private randomIncident() {
    if (this.chequered) return;
    const r = this.rng;
    const running = this.cars.filter((c) => !c.retired && !c.finished && c.mode !== "garage");
    const roll = r.random();
    if (running.length && roll < 0.35) {
      const c = r.choice(running);
      const lapTxt = this.session === "race" ? ` LAP ${c.laps}` : "";
      this.rc(
        "Other",
        `CAR ${c.num} (${c.tla}) TIME ${fmtLap(c.lapTarget)} DELETED - TRACK LIMITS AT TURN ${r.int(1, 16)}${lapTxt} ${this.utc().slice(11, 19)}`,
        { RacingNumber: c.num },
      );
    } else if (running.length >= 2 && roll < 0.55) {
      const [a, b] = r.sample(running, 2) as [Car, Car];
      this.rc(
        "Other",
        `FIA STEWARDS: TURN ${r.int(1, 16)} INCIDENT INVOLVING CARS ${a.num} (${a.tla}) AND ${b.num} (${b.tla}) NOTED - CAUSING A COLLISION`,
      );
    } else if (this.trackStatus === "1" && roll < 0.8) {
      const sector = r.int(1, 18);
      this.rc("Flag", `YELLOW IN TRACK SECTOR ${sector}`, {
        Flag: "YELLOW",
        Scope: "Sector",
        Sector: sector,
      });
      this.setTrack("2", "Yellow");
      this.at(this.now + r.uniform(15, 40), () => {
        if (this.trackStatus === "2") {
          this.rc("Flag", `CLEAR IN TRACK SECTOR ${sector}`, {
            Flag: "CLEAR",
            Scope: "Sector",
            Sector: sector,
          });
          this.setTrack("1", "AllClear");
        }
      });
    } else if (this.session === "race" && this.trackStatus === "1" && this.leaderLap > 2) {
      if (r.random() < 0.5 && this.vscCount < 2) this.vsc();
      else if (this.scCount < 1 && this.leaderLap < this.totalLaps - 6) this.safetyCar();
    }
    this.at(this.now + r.uniform(70, 260), () => this.randomIncident());
  }

  private vsc() {
    this.vscCount++;
    this.rc("SafetyCar", "VIRTUAL SAFETY CAR DEPLOYED", {
      Status: "DEPLOYED",
      Mode: "VIRTUAL SAFETY CAR",
    });
    this.setTrack("6", "VSCDeployed");
    this.at(this.now + this.rng.uniform(70, 150), () => {
      this.rc("SafetyCar", "VIRTUAL SAFETY CAR ENDING", {
        Status: "ENDING",
        Mode: "VIRTUAL SAFETY CAR",
      });
      this.setTrack("7", "VSCEnding");
      this.at(this.now + 12, () => {
        this.rc("Flag", "GREEN LIGHT - TRACK CLEAR", { Flag: "GREEN", Scope: "Track" });
        this.setTrack("1", "AllClear");
      });
    });
  }

  private safetyCar() {
    this.scCount++;
    this.rc("SafetyCar", "SAFETY CAR DEPLOYED", { Status: "DEPLOYED", Mode: "SAFETY CAR" });
    this.setTrack("4", "SCDeployed");
    const endLap = this.leaderLap + this.rng.int(3, 4);
    const waitLine = () => {
      if (this.leaderLap > this.scInLap) {
        this.rc("Flag", "GREEN LIGHT - TRACK CLEAR", { Flag: "GREEN", Scope: "Track" });
        this.setTrack("1", "AllClear");
      } else this.at(this.now + 1, waitLine);
    };
    const check = () => {
      if (this.leaderLap >= endLap) {
        this.rc("SafetyCar", "SAFETY CAR IN THIS LAP", {
          Status: "IN THIS LAP",
          Mode: "SAFETY CAR",
        });
        this.scInLap = this.leaderLap;
        this.at(this.now + 5, waitLine);
      } else this.at(this.now + 5, check);
    };
    this.at(this.now + 5, check);
  }

  // --- planning ---

  private paceFactor(): number {
    return ({ "4": 1.42, "6": 1.33, "7": 1.2 } as Record<string, number>)[this.trackStatus] ?? 1;
  }

  private planLap(c: Car, standing = false) {
    const r = this.rng;
    const base = SECTOR_BASE.reduce((a, b) => a + b, 0);
    const [off, deg] = COMPOUNDS[c.compound] ?? [0, 0.05];
    const fuel = this.session === "race" ? 0.032 * Math.max(0, this.totalLaps - c.laps) : 0;
    let t = base + c.skill + off + deg * c.tyreAge + fuel + r.gauss(0, 0.18);
    if (this.session === "quali") {
      t -= 1.4;
      if (c.mode === "out") t *= 1.28;
      else if (c.mode === "in") t *= 1.33;
      if (c.mode === "push" && r.random() < 0.15) t += r.uniform(0.3, 1.5);
      t -= 0.15 * (this.part - 1);
    }
    if (standing) t += 2.5 + c.grid * 0.12;
    if (r.random() < 0.04) t += r.uniform(0.4, 2.5);
    c.lapTarget = t;
    const w = SECTOR_BASE.map((s) => s * (1 + r.gauss(0, 0.006)));
    const total = w.reduce((a, b) => a + b, 0);
    c.lapSectors = w.map((x) => (t * x) / total);
  }

  private carAhead(c: Car): Car | null {
    const pos = this.order.indexOf(c);
    return pos > 0 ? this.order[pos - 1]! : null;
  }

  private planSector(c: Car, start: number) {
    const r = this.rng;
    const s = c.sector;
    let dur = c.lapSectors[s]! * this.paceFactor();
    if (c.pitLap && s === 2)
      dur += r.uniform(18.5, 21.5) + (r.random() < 0.1 ? r.uniform(1, 4) : 0);
    if (c.inPit && s === 0 && c.pitOut) dur += 1;
    let end = start + dur;
    if (this.session === "race") {
      const ahead = this.carAhead(c);
      const k = c.cross.length;
      if (ahead && !ahead.retired && (ahead.cross.length === k || ahead.cross.length === k + 1)) {
        const aheadEnd = ahead.cross.length > k ? ahead.cross[k]! : ahead.sectorEnd;
        const sc = ["4", "6", "7"].includes(this.trackStatus);
        if (this.trackStatus === "4") end = Math.min(end, start + c.lapSectors[s]! * 1.15);
        const gap = sc ? 0.65 : 0.25;
        if (end < aheadEnd + gap) {
          const paceDelta = ahead.lapTarget - c.lapTarget;
          const canPass =
            !sc &&
            !c.pitLap &&
            (ahead.pitLap ||
              ahead.inPit ||
              r.random() < Math.min(0.6, 0.12 + 0.35 * Math.max(0, paceDelta)));
          if (!canPass) end = aheadEnd + gap + r.uniform(0, 0.2);
        }
      }
    }
    c.sectorStart = start;
    c.sectorEnd = end;
    dur = end - start;
    const w = this.segWeights[s]!.map((x) => x * Math.max(0.5, 1 + r.gauss(0, 0.015)));
    const total = w.reduce((a, b) => a + b, 0);
    let acc = start;
    c.segEnds = w.map((x) => (acc += (dur * x) / total));
    c.segEnds[c.segEnds.length - 1] = end;
    c.seg = 0;
    this.at(c.segEnds[0]!, () => this.onSegment(c));
  }

  // --- events ---

  private segStatus(c: Car, s: number, i: number, t: number): number {
    let status = SEG_YELLOW;
    const pb = c.pbSegments[s]![i];
    if (pb == null || t < pb) {
      c.pbSegments[s]![i] = t;
      status = SEG_GREEN;
    }
    const ob = this.overallSegments[s]![i];
    if (ob == null || t < ob) {
      this.overallSegments[s]![i] = t;
      status = SEG_PURPLE;
    }
    return status;
  }

  private onSegment(c: Car) {
    if (c.retired || this.done) return;
    const s = c.sector;
    const i = c.seg;
    const prev = i > 0 ? c.segEnds[i - 1]! : c.sectorStart;
    const segTime = c.segEnds[i]! - prev;
    const pitSeg =
      (c.pitLap && s === 2 && i >= SEGMENTS[2]! - 3) || (c.pitOut && s === 0 && i === 0);
    const slow = ["4", "6", "7"].includes(this.trackStatus) || c.mode === "out" || c.mode === "in";
    const status = pitSeg ? SEG_PIT : slow ? SEG_YELLOW : this.segStatus(c, s, i, segTime);
    const data: Json = {
      Sectors: { [String(s)]: { Segments: { [String(i)]: { Status: status } } } },
    };
    if (c.pitLap && s === 2 && i === SEGMENTS[2]! - 3) {
      c.inPit = true;
      data.InPit = true;
    }
    if (c.pitOut && s === 0 && i === 1) {
      c.pitOut = false;
      data.PitOut = false;
    }
    if (s === 0 && i === 0 && c.mode === "out" && this.session === "quali") {
      data.PitOut = false;
      data.InPit = false;
    }
    for (const [key, [ps, pi, base]] of Object.entries(SPEED_POINTS)) {
      if (ps === s && pi === i && !pitSeg) this.speed(c, key, base, data);
    }
    this.line(c, data);
    if (i + 1 < c.segEnds.length) {
      c.seg++;
      this.at(c.segEnds[c.seg]!, () => this.onSegment(c));
    } else {
      this.onSectorEnd(c);
    }
  }

  private speed(c: Car, key: string, base: number, data: Json) {
    const r = this.rng;
    let v = base + c.speedBonus + r.gauss(0, 2.2);
    if (["4", "6", "7"].includes(this.trackStatus) || c.mode === "out" || c.mode === "in")
      v -= r.uniform(60, 90);
    v = Math.round(v);
    const pb = c.bestSpeeds[key];
    const personal = pb == null || v > pb;
    const overall = personal && this.cars.every((o) => o === c || v > (o.bestSpeeds[key] ?? 0));
    const speeds = (data.Speeds ??= {}) as Json;
    speeds[key] = {
      Value: String(v),
      Status: 0,
      OverallFastest: overall,
      PersonalFastest: personal,
    };
    if (personal) {
      c.bestSpeeds[key] = v;
      const ranking = this.cars
        .filter((o) => key in o.bestSpeeds)
        .sort((a, b) => b.bestSpeeds[key]! - a.bestSpeeds[key]!);
      this.emit("TimingStats", {
        Lines: Object.fromEntries(
          ranking.map((o, n) => [
            o.num,
            { BestSpeeds: { [key]: { Value: String(o.bestSpeeds[key]), Position: n + 1 } } },
          ]),
        ),
      });
    }
  }

  private sectorEntry(c: Car, s: number, t: number): Json {
    let personal = false;
    let overall = false;
    const valid =
      !(c.pitLap && s === 2) && !(c.pitOut && s === 0) && c.mode !== "out" && c.mode !== "in";
    if (valid) {
      const pb = c.pbSectors[s];
      if (pb == null || t < pb) {
        c.pbSectors[s] = t;
        personal = true;
      }
      const ob = this.overallSectors[s];
      if (personal && (ob == null || t < ob[0])) {
        const prevHolder = ob?.[1];
        this.overallSectors[s] = [t, c.num];
        overall = true;
        if (prevHolder && prevHolder !== c.num) {
          this.line(this.car(prevHolder), { Sectors: { [String(s)]: { OverallFastest: false } } });
        }
      }
      if (personal) this.emitBestSectors(s);
    }
    return { Value: fmtSector(t), Status: 0, OverallFastest: overall, PersonalFastest: personal };
  }

  private emitBestSectors(s: number) {
    const ranking = this.cars
      .filter((o) => o.pbSectors[s] != null)
      .sort((a, b) => a.pbSectors[s]! - b.pbSectors[s]!);
    this.emit("TimingStats", {
      Lines: Object.fromEntries(
        ranking.map((o, n) => [
          o.num,
          { BestSectors: { [String(s)]: { Value: fmtSector(o.pbSectors[s]!), Position: n + 1 } } },
        ]),
      ),
    });
  }

  private car(num: string): Car {
    return this.cars.find((c) => c.num === num)!;
  }

  private onSectorEnd(c: Car) {
    const s = c.sector;
    const t = c.sectorEnd - c.sectorStart;
    c.cross.push(c.sectorEnd);
    const sectors: Json = { [String(s)]: this.sectorEntry(c, s, t) };
    if (s === 0) {
      for (const o of [1, 2])
        sectors[String(o)] = { Value: "", OverallFastest: false, PersonalFastest: false };
    }
    const data: Json = { Sectors: sectors };
    if (this.session === "race") {
      this.reorder();
      Object.assign(data, this.gaps(c));
    }
    this.line(c, data);
    if (s < 2) {
      c.sector++;
      this.planSector(c, c.sectorEnd);
    } else {
      this.onLapEnd(c);
    }
  }

  private gaps(c: Car): Json {
    const k = c.cross.length - 1;
    const leader = this.order[0]!;
    if (leader === c) {
      const txt = `LAP ${Math.min(this.totalLaps, c.laps + (c.sector === 2 ? 1 : 0) + 1)}`;
      return { GapToLeader: txt, IntervalToPositionAhead: { Value: txt, Catching: false } };
    }
    const ahead = this.carAhead(c);
    let catching = false;
    if (ahead && ahead.cross.length > k && k >= 3) {
      const prev = c.cross[k - 3]! - ahead.cross[k - 3]!;
      const now = c.cross[k]! - ahead.cross[k]!;
      catching = now < prev - 0.05;
    }
    return {
      GapToLeader: this.diff(c, leader, k),
      IntervalToPositionAhead: { Value: ahead ? this.diff(c, ahead, k) : "", Catching: catching },
    };
  }

  private diff(c: Car, other: Car, k: number): string {
    if (other.cross.length <= k) return "";
    const lapsDown = Math.floor((other.cross.length - 1 - k) / 3);
    if (lapsDown >= 1 && other.cross[k + 3 * lapsDown]! < c.cross[k]!) return `${lapsDown}L`;
    return fmtGap(Math.max(0, c.cross[k]! - other.cross[k]!));
  }

  private reorder() {
    const key = (c: Car): [number, number, number] =>
      c.retired
        ? [1, -c.outOrder, 0]
        : [0, -c.cross.length, c.cross.length ? c.cross[c.cross.length - 1]! : c.grid * 0.01];
    const next = this.cars.slice().sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
    });
    this.applyOrder(next);
  }

  private applyOrder(next: Car[]) {
    const changed: Car[] = [];
    next.forEach((c, i) => {
      if (c.position !== i + 1) {
        c.position = i + 1;
        changed.push(c);
      }
    });
    this.order = next;
    if (!changed.length) return;
    const pick = (f: (c: Car) => Json) => Object.fromEntries(changed.map((c) => [c.num, f(c)]));
    this.emit("TimingData", {
      Lines: pick((c) => ({ Line: c.position, Position: String(c.position) })),
    });
    this.emit(
      "DriverList",
      pick((c) => ({ Line: c.position })),
    );
    this.emit("TimingAppData", { Lines: pick((c) => ({ Line: c.position })) });
    this.emit("TimingStats", { Lines: pick((c) => ({ Line: c.position })) });
  }

  private onLapEnd(c: Car) {
    const lapTime = c.sectorEnd - c.lapStart;
    c.laps++;
    c.tyreAge++;
    const data: Json = { NumberOfLaps: c.laps };
    const counted = c.mode === "push" || this.session === "race";
    const deleted = this.session === "quali" && c.mode === "push" && this.rng.random() < 0.06;
    let personal = false;
    let overall = false;
    if (counted && !deleted && !c.pitLap) {
      if (c.bestLap == null || lapTime < c.bestLap) {
        c.bestLap = lapTime;
        personal = true;
        data.BestLapTime = { Value: fmtLap(lapTime), Lap: c.laps };
        this.emit("TimingStats", {
          Lines: { [c.num]: { PersonalBestLapTime: { Value: fmtLap(lapTime), Lap: c.laps } } },
        });
      }
      if (personal && (this.overallLap == null || lapTime < this.overallLap[0])) {
        const prev = this.overallLap?.[1];
        this.overallLap = [lapTime, c.num];
        overall = true;
        if (prev && prev !== c.num)
          this.line(this.car(prev), { LastLapTime: { OverallFastest: false } });
      }
      const ranking = this.cars
        .filter((o) => o.bestLap != null)
        .sort((a, b) => a.bestLap! - b.bestLap!);
      this.emit("TimingStats", {
        Lines: Object.fromEntries(
          ranking.map((o, n) => [o.num, { PersonalBestLapTime: { Position: n + 1 } }]),
        ),
      });
    }
    data.LastLapTime = {
      Value: fmtLap(lapTime),
      Status: 0,
      OverallFastest: overall,
      PersonalFastest: personal,
    };
    if (!c.pitLap && c.mode !== "in") this.speed(c, "FL", FL_SPEED, data);
    const n = c.cross.length;
    const starts = [c.lapStart, c.cross[n - 3]!, c.cross[n - 2]!];
    const sectors: Json = {};
    SEGMENTS.forEach((count, s) => {
      sectors[String(s)] = {
        PreviousValue: fmtSector(c.cross[n - 3 + s]! - starts[s]!),
        Segments: Object.fromEntries(
          Array.from({ length: count }, (_, i) => [String(i), { Status: 0 }]),
        ),
      };
    });
    data.Sectors = sectors;
    if (this.session === "race") this.lapEndRace(c, data);
    else this.lapEndQuali(c, data, lapTime, deleted);
  }

  private lapEndRace(c: Car, data: Json) {
    if (c.pitLap) {
      c.pitLap = false;
      c.pitStops++;
      c.stint++;
      const [, compound] = c.stopsPlanned.shift()!;
      c.compound = compound;
      c.tyreAge = 0;
      c.tyreNew = true;
      c.pitOut = true;
      c.inPit = false;
      Object.assign(data, { NumberOfPitStops: c.pitStops, PitOut: true, InPit: false });
      this.emit("TimingAppData", {
        Lines: { [c.num]: { Stints: { [String(c.stint)]: this.stintEntry(c) } } },
      });
    } else {
      this.emit("TimingAppData", {
        Lines: { [c.num]: { Stints: { [String(c.stint)]: { TotalLaps: c.tyreAge } } } },
      });
    }
    this.line(c, data);

    if (this.order[0] === c && !this.chequered) {
      this.leaderLap = c.laps;
      if (c.laps >= this.totalLaps) {
        this.chequered = true;
        this.rc("Flag", "CHEQUERED FLAG", { Flag: "CHEQUERED", Scope: "Track" });
        this.emit("ExtrapolatedClock", {
          Utc: this.utc(),
          Remaining: fmtClock(7200 - this.now),
          Extrapolating: false,
        });
      } else {
        this.emit("LapCount", { CurrentLap: c.laps + 1 });
      }
    }
    if (this.chequered) {
      c.finished = true;
      if (this.cars.every((o) => o.finished || o.retired)) {
        this.emit("SessionStatus", { Status: "Finished" });
        this.at(this.now + 30, () => this.finalise());
      }
      return;
    }
    if (c.laps > 1 && this.rng.random() < 0.0035 && this.retiredCount < 3) {
      this.retire(c);
      return;
    }
    if (c.stopsPlanned.length && c.laps + 1 === c.stopsPlanned[0]![0]) c.pitLap = true;
    c.lapStart = c.sectorEnd;
    c.sector = 0;
    this.planLap(c);
    this.planSector(c, c.sectorEnd);
  }

  private retire(c: Car) {
    c.retired = true;
    c.outOrder = ++this.retiredCount;
    this.line(c, { Retired: true, Stopped: true, InPit: false });
    this.rc("Other", `CAR ${c.num} (${c.tla}) STOPPED ON TRACK`, { RacingNumber: c.num });
    this.reorder();
    if (this.trackStatus === "1" && this.rng.random() < 0.6 && this.vscCount < 2) this.vsc();
  }

  private finalise() {
    this.emit("SessionStatus", { Status: "Finalised" });
    this.done = true;
  }

  // --- qualifying ---

  private startPart(part: number) {
    const r = this.rng;
    this.part = part;
    const length = this.qualiParts[part - 1]!;
    this.partEnd = this.now + length;
    this.emit("TimingData", { SessionPart: part });
    this.emit("SessionStatus", { Status: "Started" });
    this.emit("ExtrapolatedClock", {
      Utc: this.utc(),
      Remaining: fmtClock(length),
      Extrapolating: true,
    });
    this.rc("Flag", "GREEN LIGHT - PIT EXIT OPEN", { Flag: "GREEN", Scope: "Track" });
    for (const c of this.cars.filter((c) => !c.knockedOut)) {
      c.mode = "garage";
      const first = this.now + r.uniform(20, Math.min(length * 0.4, 360));
      const last = this.partEnd - r.uniform(250, 330);
      c.runs = last - first > 260 ? [first, last] : [last];
      this.at(c.runs.shift()!, () => this.startRun(c));
    }
    this.at(this.partEnd, () => this.endPart());
  }

  private startRun(c: Car) {
    if (this.now >= this.partEnd || c.knockedOut) return;
    c.mode = "out";
    c.pushLeft = this.rng.random() < 0.25 ? 2 : 1;
    c.tyreNew = true;
    c.tyreAge = 0;
    const idx = c.stint++;
    this.emit("TimingAppData", {
      Lines: { [c.num]: { Stints: { [String(idx)]: this.stintEntry(c) } } },
    });
    this.line(c, { InPit: false, PitOut: true });
    c.lapStart = this.now;
    c.sector = 0;
    this.planLap(c);
    this.planSector(c, this.now);
  }

  private lapEndQuali(c: Car, data: Json, lapTime: number, deleted: boolean) {
    const p = this.part - 1;
    if (c.mode === "push" && !deleted) {
      const pb = c.partBest[p];
      if (pb == null || lapTime < pb) {
        c.partBest[p] = lapTime;
        data.BestLapTimes = { [String(p)]: { Value: fmtLap(lapTime), Lap: c.laps } };
      }
    }
    this.emit("TimingAppData", {
      Lines: {
        [c.num]: { Stints: { [String(Math.max(0, c.stint - 1))]: { TotalLaps: c.tyreAge } } },
      },
    });
    if (deleted) {
      this.rc(
        "Other",
        `CAR ${c.num} (${c.tla}) TIME ${fmtLap(lapTime)} DELETED - TRACK LIMITS AT TURN ${this.rng.int(1, 16)} ${this.utc().slice(11, 19)}`,
        { RacingNumber: c.num },
      );
    }
    this.line(c, data);
    if (c.mode === "push" && !deleted) this.qualiOrder();

    if (c.mode === "out") c.mode = "push";
    else if (c.mode === "push") {
      c.pushLeft--;
      if (c.pushLeft <= 0 || this.now > this.partEnd) c.mode = "in";
    } else if (c.mode === "in") {
      c.mode = "garage";
      this.line(c, { InPit: true });
      if (c.runs.length) {
        const next = c.runs.shift()!;
        this.at(Math.max(this.now + 90, next), () => this.startRun(c));
      }
      return;
    }
    if (c.mode === "push" && this.now > this.partEnd) c.mode = "in";
    c.lapStart = c.sectorEnd;
    c.sector = 0;
    this.planLap(c);
    this.planSector(c, c.sectorEnd);
  }

  private qualiOrder() {
    const p = this.part - 1;
    const active = this.cars.filter((c) => !c.knockedOut);
    const out = this.cars.filter((c) => c.knockedOut).sort((a, b) => a.position - b.position);
    active.sort((a, b) => {
      const ta = a.partBest[p];
      const tb = b.partBest[p];
      if (ta == null && tb == null) return a.position - b.position;
      if (ta == null) return 1;
      if (tb == null) return -1;
      return ta - tb || a.position - b.position;
    });
    this.applyOrder([...active, ...out]);
    const fastest = active[0]?.partBest[p] ?? null;
    const stats: Json = {};
    active.forEach((c, i) => {
      const best = c.partBest[p];
      if (best == null || fastest == null) return;
      const prev = i > 0 ? active[i - 1]!.partBest[p] : null;
      stats[c.num] = {
        Stats: {
          [String(p)]: {
            TimeDiffToFastest: i === 0 ? "" : fmtGap(best - fastest),
            TimeDiffToPositionAhead: i === 0 || prev == null ? "" : fmtGap(best - prev),
          },
        },
      };
    });
    if (Object.keys(stats).length) this.emit("TimingData", { Lines: stats });
  }

  private endPart() {
    this.rc("Flag", "CHEQUERED FLAG", { Flag: "CHEQUERED", Scope: "Track" });
    this.emit("ExtrapolatedClock", {
      Utc: this.utc(),
      Remaining: "00:00:00",
      Extrapolating: false,
    });
    this.at(this.now + 150, () => this.afterPart());
  }

  private afterPart() {
    this.qualiOrder();
    if (this.part === 3) {
      this.emit("SessionStatus", { Status: "Finished" });
      this.at(this.now + 30, () => this.finalise());
      return;
    }
    const keep = this.noEntries[this.part]!;
    const active = this.order.filter((c) => !c.knockedOut);
    const out = active.slice(keep);
    out.forEach((c) => (c.knockedOut = true));
    this.emit("TimingData", {
      Lines: Object.fromEntries(out.map((c) => [c.num, { KnockedOut: true }])),
    });
    this.emit("SessionStatus", { Status: "Inactive" });
    const brk = this.qualiBreaks[this.part - 1]! - 150;
    const next = this.qualiParts[this.part]!;
    this.emit("ExtrapolatedClock", {
      Utc: this.utc(),
      Remaining: fmtClock(next),
      Extrapolating: false,
    });
    const part = this.part + 1;
    this.at(this.now + Math.max(30, brk), () => this.startPart(part));
  }
}
