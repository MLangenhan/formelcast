/**
 * Timing store + engine.
 *
 * The engine owns the delay buffer and the data sources (relay or in-browser
 * demo). A 100 ms ticker moves the cutoff (`now − delay`) forward and pushes
 * the resulting view into the Zustand store, so React only re-renders at most
 * ten times per second.
 */
import { create } from "zustand";
import { DelayBuffer } from "@/lib/delayBuffer";
import { SyncEventLog, type SyncEvent } from "@/lib/syncEvents";
import type { FeedStatus, RelayMessage } from "@/lib/protocol";
import { RelayClient, type ConnectionState } from "@/lib/relayClient";
import type { FeedMessage } from "@/lib/types";
import { applyMessage, emptyView, type ViewState } from "@/lib/view";
import { MAX_DELAY, useSettings } from "./settings";

export type SourceKind = "none" | "relay" | "demo";

export interface ConnectionInfo {
  state: ConnectionState;
  attempt: number;
  error?: string;
  retryInMs?: number;
  /** true once the current relay connection ever succeeded */
  everOpened: boolean;
}

export interface TimingStore {
  view: ViewState;
  source: SourceKind;
  connection: ConnectionInfo;
  relay: { mode?: string; source?: string; feed?: FeedStatus; detail?: string };
  /** snapshot + backlog received */
  ready: boolean;
  stats: { pending: number; buffered: number; aheadMs: number };
  demoLabel?: string;
}

const initialConnection: ConnectionInfo = { state: "idle", attempt: 0, everOpened: false };

export const useTiming = create<TimingStore>()(() => ({
  view: emptyView(),
  source: "none",
  connection: initialConnection,
  relay: {},
  ready: false,
  stats: { pending: 0, buffered: 0, aheadMs: 0 },
}));

// --- engine -----------------------------------------------------------------

/** Keep a few seconds more history than the maximum delay. */
const RETENTION_MS = (MAX_DELAY + 10) * 1000;

class Engine {
  readonly buffer = new DelayBuffer<ViewState>(applyMessage, emptyView());
  readonly events = new SyncEventLog();
  private relay: RelayClient | null = null;
  private demoStop: (() => void) | null = null;
  private offset = 0; // relay clock − local clock
  private ticker: ReturnType<typeof setInterval> | null = null;
  private lastCompact = 0;
  private now: () => number = () => Date.now();

  startTicker(): void {
    if (this.ticker) return;
    this.ticker = setInterval(() => this.tick(), 100);
  }

  /** For tests: drive the engine with a fake clock. */
  setClock(now: () => number): void {
    this.now = now;
  }

  tick(): void {
    const now = this.now();
    const cutoff = now - useSettings.getState().delay * 1000;
    const changed = this.buffer.advance(cutoff);
    if (now - this.lastCompact > 2000) {
      this.buffer.compact(now - RETENTION_MS);
      this.lastCompact = now;
    }
    const newest = this.buffer.newestTs;
    const stats = {
      pending: this.buffer.pending,
      buffered: this.buffer.size,
      aheadMs: newest == null ? 0 : Math.max(0, newest - cutoff),
    };
    const prev = useTiming.getState().stats;
    const statsChanged =
      prev.pending !== stats.pending ||
      prev.buffered !== stats.buffered ||
      Math.abs(prev.aheadMs - stats.aheadMs) >= 100;
    if (changed || statsChanged) {
      useTiming.setState(changed ? { view: this.buffer.state, stats } : { stats });
    }
  }

  ingest(msg: FeedMessage): void {
    this.buffer.push(msg);
    this.events.ingest(msg);
  }

  resetData(): void {
    this.buffer.reset(emptyView());
    this.events.clear();
    useTiming.setState({ view: this.buffer.state, ready: false });
  }

  // --- relay ---

  connectRelay(url = useSettings.getState().relayUrl): void {
    this.disconnect();
    useTiming.setState({ source: "relay", relay: {}, connection: initialConnection });
    const client = new RelayClient(url, {
      onState: (state, info) =>
        useTiming.setState((s) => ({
          connection: {
            state,
            attempt: info.attempt,
            error: info.error,
            retryInMs: info.retryInMs,
            everOpened: s.connection.everOpened || state === "open",
          },
        })),
      onMessage: (m) => this.onRelayMessage(m),
    });
    this.relay = client;
    client.start();
  }

  private onRelayMessage(m: RelayMessage): void {
    switch (m.type) {
      case "hello":
        this.offset = m.now - Date.now();
        useTiming.setState({ relay: { mode: m.mode, source: m.source }, ready: false });
        break;
      case "snapshot":
        this.buffer.reset(emptyView(m.state, m.ts - this.offset));
        this.events.clear();
        useTiming.setState({ view: this.buffer.state });
        break;
      case "backlog":
        for (const raw of m.messages) this.ingest({ ...raw, ts: raw.ts - this.offset });
        break;
      case "ready":
        useTiming.setState({ ready: true });
        this.tick();
        break;
      case "msg":
        this.ingest({ ts: m.ts - this.offset, topic: m.topic, data: m.data });
        break;
      case "status":
        this.offset = Math.max(this.offset, m.now - Date.now());
        useTiming.setState((s) => ({ relay: { ...s.relay, feed: m.feed, detail: m.detail } }));
        break;
      case "reset":
        this.resetData();
        useTiming.setState({ ready: true });
        break;
    }
  }

  // --- demo ---

  startDemo(run: (ingest: (msg: FeedMessage) => void) => () => void, label: string): void {
    this.disconnect();
    this.resetData();
    useTiming.setState({
      source: "demo",
      demoLabel: label,
      ready: true,
      relay: { mode: "demo", source: label, feed: "connected" },
      connection: { state: "open", attempt: 0, everOpened: true },
    });
    this.demoStop = run((msg) => this.ingest(msg));
    this.tick();
  }

  disconnect(): void {
    this.relay?.stop();
    this.relay = null;
    this.demoStop?.();
    this.demoStop = null;
    this.resetData();
    useTiming.setState({ source: "none", connection: initialConnection, relay: {} });
  }

  /** TV-visible events for the sync assistant (newest first). */
  syncEventsBefore(at: number): SyncEvent[] {
    return this.events.before(at);
  }
}

export const engine = new Engine();

if (typeof window !== "undefined") {
  engine.startTicker();
  // Apply delay changes immediately instead of waiting for the next tick.
  useSettings.subscribe((s, prev) => {
    if (s.delay !== prev.delay) engine.tick();
  });
}
