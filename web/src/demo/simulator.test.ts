import { describe, expect, it } from "vitest";
import { deriveRows, deriveSession } from "@/lib/derive";
import { applyMessage, emptyView, type ViewState } from "@/lib/view";
import { Simulator } from "./simulator";

function run(sim: Simulator, limit = Infinity): ViewState {
  let v = emptyView();
  let n = 0;
  for (const ev of sim.events()) {
    v = applyMessage(v, { ts: ev.t * 1000, topic: ev.topic, data: ev.data });
    if (++n >= limit) break;
  }
  return v;
}

describe("demo simulator", () => {
  it("runs a full race with 22 drivers", () => {
    const v = run(new Simulator({ session: "race", laps: 10, seed: 4 }));
    const meta = deriveSession(v.feed);
    expect(meta.kind).toBe("race");
    const rows = deriveRows(v.feed, meta);
    expect(rows).toHaveLength(22);
    expect(rows.map((r) => r.position)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    expect(v.feed.SessionStatus?.Status).toBe("Finalised");
    expect(rows[0]!.laps).toBe(10);
    // lap history for the winner is complete
    expect(v.history.laps[rows[0]!.num]).toHaveLength(10);
    // colours: someone holds the overall best sector
    const purple = rows.flatMap((r) => r.sectors).filter((s) => s.color === "purple");
    expect(purple.length).toBeGreaterThan(0);
  });

  it("is deterministic for a seed", () => {
    const a = run(new Simulator({ session: "race", laps: 5, seed: 9, startUtc: 0 }), 4000);
    const b = run(new Simulator({ session: "race", laps: 5, seed: 9, startUtc: 0 }), 4000);
    expect(a.feed.TimingData).toEqual(b.feed.TimingData);
  });

  it("runs qualifying with knockouts", () => {
    const v = run(
      new Simulator({
        session: "quali",
        seed: 2,
        qualiParts: [300, 300, 300],
        qualiBreaks: [200, 200],
      }),
    );
    const meta = deriveSession(v.feed);
    expect(meta.kind).toBe("quali");
    expect(meta.part).toBe(3);
    const rows = deriveRows(v.feed, meta);
    expect(rows.filter((r) => r.knockedOut)).toHaveLength(12);
    expect(rows.slice(0, 10).every((r) => !r.knockedOut && r.best.value)).toBe(true);
    expect(rows[0]!.best.color).toBe("purple");
  });

  it("marks the elimination zone during Q1", () => {
    const sim = new Simulator({
      session: "quali",
      seed: 5,
      qualiParts: [600, 300, 300],
      qualiBreaks: [200, 200],
    });
    let v = emptyView();
    for (const ev of sim.events()) {
      if (ev.t > 590) break;
      v = applyMessage(v, { ts: ev.t * 1000, topic: ev.topic, data: ev.data });
    }
    const meta = deriveSession(v.feed);
    expect(meta.advance).toBe(16);
    const rows = deriveRows(v.feed, meta);
    expect(rows.filter((r) => r.danger).map((r) => r.position)).toEqual([17, 18, 19, 20, 21, 22]);
  });
});
