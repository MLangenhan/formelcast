import { describe, expect, it } from "vitest";
import { delayFromLapEvent, LapEventLog } from "./lapEvents";

describe("sync assistant", () => {
  it("computes the delay from the arrival time of the last lap", () => {
    const log = new LapEventLog();
    log.ingest({
      ts: 10_000,
      topic: "TimingData",
      data: { Lines: { "3": { LastLapTime: { Value: "1:30.1" }, NumberOfLaps: 4 } } },
    });
    log.ingest({
      ts: 15_000,
      topic: "TimingData",
      data: { Lines: { "8": { LastLapTime: { Value: "1:30.9" } } } },
    });
    log.ingest({
      ts: 40_000,
      topic: "TimingData",
      data: { Lines: { "3": { LastLapTime: { Value: "1:29.9" } } } },
    });
    const events = log.latestBefore(38_500);
    expect(events.map((e) => e.num)).toEqual(["8", "3"]);
    const ev3 = events.find((e) => e.num === "3")!;
    expect(ev3.ts).toBe(10_000);
    expect(delayFromLapEvent(ev3, 38_500)).toBe(28.5);
    expect(delayFromLapEvent(ev3, 500_000)).toBe(120);
  });
});
