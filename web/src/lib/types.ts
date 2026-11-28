/**
 * Types for the F1 live timing topics we use.
 *
 * Field names follow what the feed sends (and what FastF1 parses). Everything
 * is optional because diffs only carry changed fields and some sessions omit
 * parts. Arrays may arrive as index-keyed objects, see {@link Indexed}.
 */

/** An array that may also arrive as `{"0": ..., "2": ...}`. */
export type Indexed<T> = T[] | Record<string, T>;

export interface DriverListEntry {
  RacingNumber?: string;
  BroadcastName?: string;
  FullName?: string;
  Tla?: string;
  Line?: number;
  TeamName?: string;
  TeamColour?: string;
  FirstName?: string;
  LastName?: string;
  Reference?: string;
  HeadshotUrl?: string;
  CountryCode?: string;
}
export type DriverList = Record<string, DriverListEntry>;

export interface Segment {
  Status?: number;
}

export interface FlaggedValue {
  Value?: string;
  Status?: number;
  OverallFastest?: boolean;
  PersonalFastest?: boolean;
}

export interface Sector extends FlaggedValue {
  Stopped?: boolean;
  PreviousValue?: string;
  Segments?: Indexed<Segment>;
}

export interface TimingLine {
  Line?: number;
  Position?: string;
  ShowPosition?: boolean;
  RacingNumber?: string;
  Retired?: boolean;
  InPit?: boolean;
  PitOut?: boolean;
  Stopped?: boolean;
  Status?: number;
  NumberOfLaps?: number;
  NumberOfPitStops?: number;
  GapToLeader?: string;
  IntervalToPositionAhead?: { Value?: string; Catching?: boolean };
  TimeDiffToFastest?: string;
  TimeDiffToPositionAhead?: string;
  Sectors?: Indexed<Sector>;
  Speeds?: Partial<Record<SpeedKey, FlaggedValue>>;
  BestLapTime?: { Value?: string; Lap?: number };
  LastLapTime?: FlaggedValue;
  // qualifying
  KnockedOut?: boolean;
  Cutoff?: boolean;
  BestLapTimes?: Indexed<{ Value?: string; Lap?: number }>;
  Stats?: Indexed<{ TimeDiffToFastest?: string; TimeDiffToPositionAhead?: string }>;
}

export interface TimingData {
  Lines?: Record<string, TimingLine>;
  Withheld?: boolean;
  SessionPart?: number;
  NoEntries?: Indexed<number>;
  CutOffTime?: string;
  CutOffPercentage?: string;
}

export type SpeedKey = "I1" | "I2" | "FL" | "ST";

export interface Stint {
  LapFlags?: number;
  Compound?: string;
  New?: string;
  TyresNotChanged?: string;
  TotalLaps?: number;
  StartLaps?: number;
  LapTime?: string;
  LapNumber?: number;
}

export interface TimingAppData {
  Lines?: Record<
    string,
    { RacingNumber?: string; Line?: number; GridPos?: string; Stints?: Indexed<Stint> }
  >;
}

export interface TimingStats {
  Withheld?: boolean;
  SessionType?: string;
  Lines?: Record<
    string,
    {
      Line?: number;
      RacingNumber?: string;
      PersonalBestLapTime?: { Value?: string; Lap?: number; Position?: number };
      BestSectors?: Indexed<{ Value?: string; Position?: number }>;
      BestSpeeds?: Partial<Record<SpeedKey, { Value?: string; Position?: number }>>;
    }
  >;
}

export interface SessionInfo {
  Meeting?: {
    Key?: number;
    Name?: string;
    OfficialName?: string;
    Location?: string;
    Country?: { Key?: number; Code?: string; Name?: string };
    Circuit?: { Key?: number; ShortName?: string };
  };
  Key?: number;
  Type?: string;
  Name?: string;
  Number?: number;
  StartDate?: string;
  EndDate?: string;
  GmtOffset?: string;
  Path?: string;
}

export interface SessionStatus {
  Status?: string;
}

export interface TrackStatus {
  Status?: string;
  Message?: string;
}

export interface LapCount {
  CurrentLap?: number;
  TotalLaps?: number;
}

export interface ExtrapolatedClock {
  Utc?: string;
  Remaining?: string;
  Extrapolating?: boolean;
}

export interface RaceControlMessage {
  Utc?: string;
  Lap?: number;
  Category?: string;
  Flag?: string;
  Scope?: string;
  Sector?: number;
  RacingNumber?: string;
  Status?: string;
  Mode?: string;
  Message?: string;
}

export interface RaceControlMessages {
  Messages?: Indexed<RaceControlMessage>;
}

export interface WeatherData {
  AirTemp?: string;
  Humidity?: string;
  Pressure?: string;
  Rainfall?: string;
  TrackTemp?: string;
  WindDirection?: string;
  WindSpeed?: string;
}

/** The merged state of all topics, keyed by topic name. */
export interface FeedState {
  DriverList?: DriverList;
  TimingData?: TimingData;
  TimingAppData?: TimingAppData;
  TimingStats?: TimingStats;
  SessionInfo?: SessionInfo;
  SessionStatus?: SessionStatus;
  TrackStatus?: TrackStatus;
  LapCount?: LapCount;
  ExtrapolatedClock?: ExtrapolatedClock;
  RaceControlMessages?: RaceControlMessages;
  WeatherData?: WeatherData;
  [topic: string]: unknown;
}

/** One feed message as delivered by the relay (ts in local ms). */
export interface FeedMessage {
  ts: number;
  topic: string;
  data: unknown;
}
