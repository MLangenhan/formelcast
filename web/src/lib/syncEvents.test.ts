import { describe, expect, it } from "vitest";
import { delayFromClock, delayFromEvent, SyncEventLog } from "./syncEvents";

describe("sync events", () => {
  it("collects line crossings, pit, track and session events", () => {
    const log = new SyncEventLog();
    log.ingest({ ts: 1_000, topic: "TrackStatus", data: { Status: "1" } });
    log.ingest({ ts: 1_000, topic: "SessionStatus", data: { Status: "Inactive" } });
    log.ingest({ ts: 10_000, topic: "SessionStatus", data: { Status: "Started" } });
    log.ingest({
      ts: 12_000,
      topic: "TimingData",
      data: { Lines: { "3": { LastLapTime: { Value: "1:30.1" }, NumberOfLaps: 4 } } },
    });
    log.ingest({ ts: 13_000, topic: "TimingData", data: { Lines: { "8": { InPit: true } } } });
    log.ingest({ ts: 14_000, topic: "TrackStatus", data: { Status: "4" } });
    log.ingest({ ts: 14_500, topic: "TrackStatus", data: { Status: "4" } });
    log.ingest({
      ts: 15_000,
      topic: "RaceControlMessages",
      data: {
        Messages: { "3": { Category: "SafetyCar", Message: "SAFETY CAR DEPLOYED", Utc: "x" } },
      },
    });
    log.ingest({
      ts: 15_000,
      topic: "RaceControlMessages",
      data: { Messages: [{ Category: "Other", Message: "NOTED" }] },
    });
    const ev = log.before(20_000);
    expect(ev.map((e) => [e.kind, e.text])).toEqual([
      ["flag", "SAFETY CAR DEPLOYED"],
      ["track", "Safety Car"],
      ["pit", "fährt in die Box"],
      ["lap", "1:30.1"],
      ["session", "Session gestartet"],
    ]);
    expect(log.before(12_500).map((e) => e.kind)).toEqual(["lap", "session"]);
  });

  it("computes delays", () => {
    expect(delayFromEvent({ ts: 10_000 }, 38_500)).toBe(28.5);
    expect(delayFromEvent({ ts: 0 }, 500_000)).toBe(120);
    // clock said 600 s remaining at t=0; now t=100 s; TV shows 530 s left → TV is 30 s behind
    expect(delayFromClock(600, 0, 530, 100_000)).toBeCloseTo(30);
  });
});
