import { describe, expect, it } from "vitest";
import { matchRace, parseFastestLaps, parsePoles, type ErgastRace } from "./circuitInfo";

const circuit = {
  circuitId: "losail",
  circuitName: "Lusail International Circuit",
  Location: { lat: "25.49", long: "51.4542", locality: "Lusail", country: "Qatar" },
};
const driver = (code: string) => ({ code, givenName: "A", familyName: code });

describe("circuit history", () => {
  it("matches the race weekend by date", () => {
    const races = [
      {
        season: "2026",
        round: "21",
        raceName: "Las Vegas",
        date: "2026-11-22",
        Circuit: { ...circuit, circuitId: "vegas" },
      },
      { season: "2026", round: "22", raceName: "Qatar", date: "2026-11-29", Circuit: circuit },
    ] as ErgastRace[];
    expect(matchRace(races, new Date("2026-11-28T21:00:00"))?.Circuit.circuitId).toBe("losail");
    expect(matchRace(races, new Date("2026-06-01T12:00:00Z"))).toBeNull();
  });

  it("takes the best of Q1/Q2/Q3 and sorts newest first", () => {
    const races = [
      {
        season: "2024",
        round: "1",
        raceName: "",
        date: "",
        Circuit: circuit,
        QualifyingResults: [
          { Q1: "1:21.579", Q2: "1:20.687", Q3: "1:20.520", Driver: driver("VER") },
        ],
      },
      {
        season: "2025",
        round: "1",
        raceName: "",
        date: "",
        Circuit: circuit,
        QualifyingResults: [
          { Q1: "1:20.234", Q2: "1:19.650", Q3: "1:19.387", Driver: driver("PIA") },
        ],
      },
    ] as ErgastRace[];
    const poles = parsePoles(races);
    expect(poles.map((p) => [p.season, p.code, p.time])).toEqual([
      [2025, "PIA", "1:19.387"],
      [2024, "VER", "1:20.520"],
    ]);
    expect(poles[0]!.seconds).toBeCloseTo(79.387);
  });

  it("parses fastest race laps", () => {
    const races = [
      {
        season: "2024",
        round: "1",
        raceName: "",
        date: "",
        Circuit: circuit,
        Results: [{ Driver: driver("NOR"), FastestLap: { Time: { time: "1:22.384" } } }],
      },
      {
        season: "2023",
        round: "1",
        raceName: "",
        date: "",
        Circuit: circuit,
        Results: [{ Driver: driver("VER") }],
      },
    ] as ErgastRace[];
    expect(parseFastestLaps(races).map((l) => l.code)).toEqual(["NOR"]);
  });
});
