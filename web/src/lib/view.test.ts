import { describe, expect, it } from "vitest";
import { applyMessage, emptyView } from "./view";
import type { FeedMessage } from "./types";

const m = (ts: number, topic: string, data: unknown): FeedMessage => ({ ts, topic, data });

describe("view reducer", () => {
  it("merges topics and records laps", () => {
    let v = emptyView();
    v = applyMessage(
      v,
      m(1, "TimingAppData", { Lines: { "3": { Stints: [{ Compound: "SOFT", TotalLaps: 0 }] } } }),
    );
    v = applyMessage(
      v,
      m(2, "TimingData", {
        Lines: {
          "3": {
            Position: "1",
            GapToLeader: "LAP 2",
            Sectors: [{ Value: "29.1" }, { Value: "34.0" }, { Value: "" }],
          },
        },
      }),
    );
    v = applyMessage(
      v,
      m(3, "TimingData", { Lines: { "3": { Sectors: { "2": { Value: "27.2" } } } } }),
    );
    v = applyMessage(
      v,
      m(4, "TimingData", {
        Lines: {
          "3": { NumberOfLaps: 1, LastLapTime: { Value: "1:30.300", PersonalFastest: true } },
        },
      }),
    );
    const laps = v.history.laps["3"]!;
    expect(laps).toHaveLength(1);
    expect(laps[0]).toMatchObject({
      lap: 1,
      position: 1,
      gap: 0,
      compound: "SOFT",
      personalBest: true,
    });
    expect(laps[0]!.time).toBeCloseTo(90.3);
    expect(laps[0]!.sectors).toEqual([29.1, 34.0, 27.2]);
  });

  it("flags pit laps", () => {
    let v = emptyView();
    v = applyMessage(v, m(1, "TimingData", { Lines: { "7": { InPit: true } } }));
    v = applyMessage(
      v,
      m(2, "TimingData", {
        Lines: {
          "7": { NumberOfLaps: 5, LastLapTime: { Value: "1:52.000" }, InPit: false, PitOut: true },
        },
      }),
    );
    v = applyMessage(
      v,
      m(3, "TimingData", {
        Lines: { "7": { NumberOfLaps: 6, LastLapTime: { Value: "1:33.000" } } },
      }),
    );
    const laps = v.history.laps["7"]!;
    expect(laps.map((l) => [l.lap, l.pitIn, l.pitOut])).toEqual([
      [5, true, false],
      [6, false, true],
    ]);
  });

  it("ignores flag-only LastLapTime updates", () => {
    let v = emptyView();
    v = applyMessage(
      v,
      m(1, "TimingData", { Lines: { "1": { LastLapTime: { OverallFastest: false } } } }),
    );
    expect(v.history.laps["1"]).toBeUndefined();
  });
});
