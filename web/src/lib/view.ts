/**
 * The dashboard's view state: merged feed + derived lap history.
 *
 * `applyMessage` is a pure reducer, so the delay buffer can rebuild the state
 * deterministically from a base snapshot and a list of messages.
 */
import { deepMerge, itemAt, toList } from "./merge";
import { parseGap, parseTime } from "./timing";
import type { FeedMessage, FeedState, TimingData, TimingLine } from "./types";

export interface LapRecord {
  lap: number;
  time: number | null;
  sectors: (number | null)[];
  position: number | null;
  /** seconds behind the leader at the line (race only) */
  gap: number | null;
  compound: string | null;
  tyreAge: number | null;
  pitIn: boolean;
  pitOut: boolean;
  personalBest: boolean;
  overallBest: boolean;
  ts: number;
}

export interface WeatherSample {
  ts: number;
  air: number | null;
  track: number | null;
  humidity: number | null;
  rain: boolean;
  wind: number | null;
}

export interface History {
  laps: Record<string, LapRecord[]>;
  /** WeatherData samples (about one per minute) */
  weather: WeatherSample[];
  /** pit flags seen during the lap that is currently being driven */
  open: Record<string, { pitIn: boolean; pitOut: boolean }>;
}

export interface ViewState {
  feed: FeedState;
  history: History;
  /** timestamp of the last applied message */
  lastTs: number;
  /** receive time of the last ExtrapolatedClock message (for extrapolating the clock) */
  clockTs: number | null;
}

export const emptyView = (feed: FeedState = {}, ts = 0): ViewState => ({
  feed,
  history: { laps: {}, open: {}, weather: [] },
  lastTs: ts,
  clockTs: feed.ExtrapolatedClock ? ts : null,
});

export function applyMessage(view: ViewState, msg: FeedMessage): ViewState {
  const feed = applyTopic(view.feed, msg.topic, msg.data);
  let history = view.history;
  if (msg.topic === "TimingData") {
    history = updateHistory(history, feed, msg.data as TimingData, msg.ts);
  } else if (msg.topic === "WeatherData") {
    history = { ...history, weather: addWeather(history.weather, feed, msg.ts) };
  }
  return {
    feed,
    history,
    lastTs: Math.max(view.lastTs, msg.ts),
    clockTs: msg.topic === "ExtrapolatedClock" ? msg.ts : view.clockTs,
  };
}

export function applyTopic(feed: FeedState, topic: string, data: unknown): FeedState {
  return { ...feed, [topic]: deepMerge(feed[topic], data) };
}

const num = (v: string | undefined): number | null => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? n : null;
};

function addWeather(list: WeatherSample[], feed: FeedState, ts: number): WeatherSample[] {
  const w = feed.WeatherData ?? {};
  const sample: WeatherSample = {
    ts,
    air: num(w.AirTemp),
    track: num(w.TrackTemp),
    humidity: num(w.Humidity),
    rain: !!w.Rainfall && w.Rainfall !== "0",
    wind: num(w.WindSpeed),
  };
  const next = list.length >= 600 ? list.slice(-599) : list.slice();
  next.push(sample);
  return next;
}

function updateHistory(
  history: History,
  feed: FeedState,
  diff: TimingData | undefined,
  ts: number,
): History {
  const lines = diff?.Lines;
  if (!lines) return history;
  let laps = history.laps;
  let open = history.open;

  for (const [num, d] of Object.entries(lines)) {
    if (!d || typeof d !== "object") continue;
    const lastValue = d.LastLapTime?.Value;
    if (!lastValue) {
      if (d.InPit === true || d.PitOut === true) {
        const cur = open[num] ?? { pitIn: false, pitOut: false };
        open = {
          ...open,
          [num]: { pitIn: cur.pitIn || d.InPit === true, pitOut: cur.pitOut || d.PitOut === true },
        };
      }
      continue;
    }

    const line: TimingLine = feed.TimingData?.Lines?.[num] ?? {};
    const list = laps[num] ?? [];
    const prevLap = list.length ? list[list.length - 1]!.lap : 0;
    const lapNo = typeof line.NumberOfLaps === "number" ? line.NumberOfLaps : prevLap + 1;
    const stints = toList(feed.TimingAppData?.Lines?.[num]?.Stints);
    const stint = stints[stints.length - 1];
    const gap = parseGap(line.GapToLeader);
    const flags = open[num] ?? { pitIn: false, pitOut: false };
    const sectors = toList(line.Sectors).map((s) => parseTime(s?.Value || s?.PreviousValue));
    const record: LapRecord = {
      lap: lapNo,
      time: parseTime(lastValue),
      sectors: [0, 1, 2].map((i) => sectors[i] ?? null),
      position: line.Position ? Number(line.Position) : null,
      gap: gap.kind === "leader" ? 0 : gap.kind === "time" ? gap.seconds : null,
      compound: stint?.Compound ?? null,
      tyreAge: stint?.TotalLaps ?? null,
      pitIn: flags.pitIn || d.InPit === true,
      pitOut: flags.pitOut,
      personalBest: !!line.LastLapTime?.PersonalFastest,
      overallBest: !!line.LastLapTime?.OverallFastest,
      ts,
    };
    const next =
      list.length && list[list.length - 1]!.lap === lapNo ? list.slice(0, -1) : list.slice();
    next.push(record);
    laps = { ...laps, [num]: next };
    // a PitOut arriving together with the line crossing belongs to the next lap
    open = { ...open, [num]: { pitIn: false, pitOut: d.PitOut === true } };
  }
  return laps === history.laps && open === history.open ? history : { ...history, laps, open };
}

/** Convenience: item i of a sector list. */
export const sectorAt = (line: TimingLine | undefined, i: number) => itemAt(line?.Sectors, i);
