import { describe, expect, it } from "vitest";
import { deepMerge, itemAt, toList } from "./merge";

describe("deepMerge", () => {
  it("merges objects recursively", () => {
    const target = { Lines: { "1": { Position: "1", GapToLeader: "" } } };
    const out = deepMerge(target, {
      Lines: { "1": { GapToLeader: "+1.2" }, "44": { Position: "2" } },
    });
    expect(out).toEqual({
      Lines: { "1": { Position: "1", GapToLeader: "+1.2" }, "44": { Position: "2" } },
    });
  });

  it("merges index-keyed objects into arrays", () => {
    const target = { Sectors: [{ Value: "30.1" }, { Value: "31.2" }, { Value: "" }] };
    const out = deepMerge(target, { Sectors: { "0": { Value: "29.9" }, "2": { Value: "28.0" } } });
    expect(out).toEqual({ Sectors: [{ Value: "29.9" }, { Value: "31.2" }, { Value: "28.0" }] });
  });

  it("extends arrays for new indices", () => {
    const out = deepMerge(
      { Stints: [{ Compound: "SOFT" }] },
      { Stints: { "1": { Compound: "HARD" } } },
    );
    expect(out).toEqual({ Stints: [{ Compound: "SOFT" }, { Compound: "HARD" }] });
  });

  it("merges nested segments", () => {
    const target = { Sectors: [{ Segments: [{ Status: 0 }, { Status: 0 }] }] };
    const out = deepMerge(target, { Sectors: { "0": { Segments: { "1": { Status: 2051 } } } } });
    expect(out).toEqual({ Sectors: [{ Segments: [{ Status: 0 }, { Status: 2051 }] }] });
  });

  it("replaces arrays and scalars", () => {
    expect(deepMerge({ M: [1, 2] }, { M: [3] })).toEqual({ M: [3] });
    expect(deepMerge({ a: { b: 1 } }, { a: null })).toEqual({ a: null });
    expect(deepMerge(undefined, { a: 1 })).toEqual({ a: 1 });
  });

  it("does not mutate inputs and shares unchanged branches", () => {
    const target = { Lines: { "1": { X: 1 }, "2": { Y: { deep: true } } } };
    const frozen = structuredClone(target);
    const source = { Lines: { "1": { X: 2 } } };
    const out = deepMerge(target, source) as typeof target;
    expect(target).toEqual(frozen);
    expect(out.Lines["2"]).toBe(target.Lines["2"]);
    expect(out.Lines["1"]).not.toBe(target.Lines["1"]);
  });

  it("does not alias source arrays", () => {
    const source = { Messages: [{ Message: "x" }] };
    const out = deepMerge({}, source) as typeof source;
    out.Messages[0]!.Message = "changed";
    expect(source.Messages[0]!.Message).toBe("x");
  });

  it("handles _deleted", () => {
    expect(deepMerge({ L: { "1": {}, "2": {} } }, { L: { _deleted: ["2"] } })).toEqual({
      L: { "1": {} },
    });
  });
});

describe("toList / itemAt", () => {
  it("normalises index-keyed objects", () => {
    expect(toList({ "1": "b", "0": "a", "10": "c" })).toEqual(["a", "b", "c"]);
    expect(toList(["x"])).toEqual(["x"]);
    expect(toList(undefined)).toEqual([]);
    expect(itemAt({ "2": "z" }, 2)).toBe("z");
    expect(itemAt(["a", "b"], 1)).toBe("b");
  });
});
