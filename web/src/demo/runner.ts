/**
 * Plays the synthetic session in real time into the dashboard.
 *
 * Like relay/relay/player.py: events before `start` are delivered at once but
 * stamped in the past, so a delay set by the user takes effect immediately.
 * When the session ends, a new one starts after a short pause.
 */
import type { FeedMessage } from "@/lib/types";
import { Simulator, type SessionType } from "./simulator";

export interface DemoOptions {
  session: SessionType;
  /** seconds of simulated time to skip at the start */
  start?: number;
  speed?: number;
  laps?: number;
}

export const DEMO_PRESETS: Record<SessionType, Required<Omit<DemoOptions, "session">>> = {
  race: { start: 9 * 60, speed: 1, laps: 50 },
  quali: { start: 7 * 60, speed: 1, laps: 0 },
};

export function runDemo(opts: DemoOptions, ingest: (msg: FeedMessage) => void): () => void {
  const preset = DEMO_PRESETS[opts.session];
  const speed = opts.speed ?? preset.speed;
  const start = opts.start ?? preset.start;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const play = () => {
    const t0 = Date.now();
    const sim = new Simulator({
      session: opts.session,
      laps: opts.laps ?? preset.laps,
      startUtc: t0 - start * 1000,
    });
    const events = sim.events();
    let next = events.next();
    const stamp = (t: number) => t0 + ((t - start) / speed) * 1000;

    const pump = () => {
      if (stopped) return;
      const simNow = start + ((Date.now() - t0) / 1000) * speed;
      while (!next.done && next.value.t <= simNow) {
        const ev = next.value;
        ingest({ ts: stamp(ev.t), topic: ev.topic, data: ev.data });
        next = events.next();
      }
      if (next.done) {
        timer = setTimeout(play, 20_000);
        return;
      }
      const wait = Math.max(10, Math.min(250, ((next.value.t - simNow) / speed) * 1000));
      timer = setTimeout(pump, wait);
    };
    pump();
  };

  play();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
