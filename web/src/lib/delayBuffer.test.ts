import { describe, expect, it } from "vitest";
import { DelayBuffer } from "./delayBuffer";
import type { FeedMessage } from "./types";

type S = { applied: number[] };
const reducer = (s: S, m: FeedMessage): S => ({ applied: [...s.applied, m.data as number] });
const msg = (ts: number, n = ts): FeedMessage => ({ ts, topic: "T", data: n });

describe("DelayBuffer", () => {
  it("applies only messages with ts <= now - delay", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    const t0 = 1_000_000;
    b.push(msg(t0));
    b.push(msg(t0 + 500));
    const delay = 30_000;
    const at = (now: number) => b.advance(now - delay);
    at(t0 + delay - 1);
    expect(b.state.applied).toEqual([]);
    at(t0 + delay);
    expect(b.state.applied).toEqual([t0]);
    at(t0 + 500 + delay - 1);
    expect(b.state.applied).toEqual([t0]);
    at(t0 + 500 + delay);
    expect(b.state.applied).toEqual([t0, t0 + 500]);
    expect(b.pending).toBe(0);
  });

  it("increasing the delay rewinds exactly, decreasing fast-forwards", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    for (let t = 0; t < 100; t += 10) b.push(msg(t));
    b.advance(95);
    expect(b.state.applied).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
    b.advance(45); // delay increased by 50
    expect(b.state.applied).toEqual([0, 10, 20, 30, 40]);
    b.advance(1000); // delay decreased
    expect(b.state.applied).toHaveLength(10);
  });

  it("is equivalent to applying all messages up to the cutoff, whatever the path", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    const all = Array.from({ length: 200 }, (_, i) => msg(i * 7));
    all.forEach((m) => b.push(m));
    const cutoffs = [50, 400, 120, 1300, 1299, 10, 900, 1400];
    for (const c of cutoffs) {
      b.advance(c);
      const expected = all.filter((m) => m.ts <= c).map((m) => m.data);
      expect(b.state.applied).toEqual(expected);
    }
  });

  it("compacts old messages into the base without changing the view", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    for (let t = 0; t < 100; t += 10) b.push(msg(t));
    b.advance(100);
    const before = b.state.applied;
    b.compact(50);
    expect(b.size).toBe(5);
    expect(b.state.applied).toEqual(before);
    // rewinding still works for the retained window
    b.advance(60);
    expect(b.state.applied).toEqual([0, 10, 20, 30, 40, 50, 60]);
  });

  it("never compacts messages that are not applied yet", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    for (let t = 0; t < 100; t += 10) b.push(msg(t));
    b.advance(20);
    b.compact(1000);
    expect(b.size).toBe(7);
    b.advance(1000);
    expect(b.state.applied).toHaveLength(10);
  });

  it("inserts out-of-order messages correctly", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    b.push(msg(10));
    b.push(msg(30));
    b.advance(40);
    b.push(msg(20));
    b.advance(40);
    expect(b.state.applied).toEqual([10, 20, 30]);
  });

  it("reset replaces the base", () => {
    const b = new DelayBuffer<S>(reducer, { applied: [] });
    b.push(msg(1));
    b.advance(5);
    b.reset({ applied: [-1] });
    expect(b.state.applied).toEqual([-1]);
    expect(b.size).toBe(0);
  });
});
