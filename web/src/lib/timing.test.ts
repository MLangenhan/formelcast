import { describe, expect, it } from "vitest";
import {
  flagColor,
  formatLap,
  parseClock,
  parseGap,
  parseTime,
  segmentColor,
  sessionKind,
} from "./timing";

describe("timing helpers", () => {
  it("parses lap and sector times", () => {
    expect(parseTime("1:31.234")).toBeCloseTo(91.234);
    expect(parseTime("29.876")).toBeCloseTo(29.876);
    expect(parseTime("")).toBeNull();
    expect(parseTime(undefined)).toBeNull();
    expect(parseTime("abc")).toBeNull();
  });

  it("formats lap times", () => {
    expect(formatLap(91.234)).toBe("1:31.234");
    expect(formatLap(29.5)).toBe("29.500");
    expect(formatLap(60.05)).toBe("1:00.050");
  });

  it("parses gaps", () => {
    expect(parseGap("+1.234")).toEqual({ kind: "time", seconds: 1.234 });
    expect(parseGap("1L")).toEqual({ kind: "laps", laps: 1 });
    expect(parseGap("2 L")).toEqual({ kind: "laps", laps: 2 });
    expect(parseGap("LAP 12")).toEqual({ kind: "leader", lap: 12 });
    expect(parseGap("")).toEqual({ kind: "none" });
  });

  it("maps colours", () => {
    expect(flagColor({ Value: "30.1", OverallFastest: true, PersonalFastest: true })).toBe(
      "purple",
    );
    expect(flagColor({ Value: "30.1", PersonalFastest: true })).toBe("green");
    expect(flagColor({ Value: "30.1" })).toBe("yellow");
    expect(flagColor({ Value: "" })).toBe("none");
    expect(segmentColor(2051)).toBe("purple");
    expect(segmentColor(2049)).toBe("green");
    expect(segmentColor(2048)).toBe("yellow");
    expect(segmentColor(2064)).toBe("pit");
    expect(segmentColor(0)).toBe("none");
    expect(segmentColor(2052)).toBe("other");
  });

  it("detects session kinds", () => {
    expect(sessionKind("Race", "Race")).toBe("race");
    expect(sessionKind("Race", "Sprint")).toBe("race");
    expect(sessionKind("Qualifying", "Sprint Qualifying")).toBe("quali");
    expect(sessionKind("Practice", "Practice 2")).toBe("practice");
    expect(parseClock("01:02:03")).toBe(3723);
  });
});

describe("formatDelta", () => {
  it("never shows a signed zero", async () => {
    const { formatDelta } = await import("./timing");
    expect(formatDelta(-0.0001)).toBe("±0.000");
    expect(formatDelta(0.1234)).toBe("+0.123");
    expect(formatDelta(-1.5)).toBe("−1.500");
  });
});
