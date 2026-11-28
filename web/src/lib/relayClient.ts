/** WebSocket client for the local relay with automatic reconnect. */
import { parseRelayMessage, type RelayMessage } from "./protocol";

export type ConnectionState = "idle" | "connecting" | "open" | "retrying" | "closed";

export interface RelayClientEvents {
  onMessage(msg: RelayMessage): void;
  onState(
    state: ConnectionState,
    info: { attempt: number; error?: string; retryInMs?: number },
  ): void;
}

export class RelayClient {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private everOpened = false;

  private readonly url: string;
  private readonly events: RelayClientEvents;

  constructor(url: string, events: RelayClientEvents) {
    this.url = url;
    this.events = events;
  }

  start(): void {
    this.stopped = false;
    this.attempt = 0;
    this.everOpened = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null;
      ws.close();
    }
    this.events.onState("closed", { attempt: this.attempt });
  }

  get hasConnected(): boolean {
    return this.everOpened;
  }

  private open(): void {
    this.attempt++;
    this.events.onState("connecting", { attempt: this.attempt });
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      this.scheduleRetry(err instanceof Error ? err.message : String(err));
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.everOpened = true;
      this.events.onState("open", { attempt: 0 });
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      const msg = parseRelayMessage(ev.data);
      if (msg) this.events.onMessage(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.scheduleRetry(
        ev.reason || (ev.code === 1006 ? "Verbindung fehlgeschlagen" : `Code ${ev.code}`),
      );
    };
  }

  private scheduleRetry(error: string): void {
    if (this.stopped) return;
    const retryInMs = Math.min(10_000, 1000 * 2 ** Math.min(4, this.attempt - 1));
    this.events.onState("retrying", { attempt: this.attempt, error, retryInMs });
    this.timer = setTimeout(() => this.open(), retryInMs);
  }
}
