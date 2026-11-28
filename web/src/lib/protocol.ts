/** Messages sent by the relay (see relay/relay/hub.py). */
import type { FeedState } from "./types";

export interface RawMessage {
  ts: number;
  topic: string;
  data: unknown;
}

export type RelayMessage =
  | {
      type: "hello";
      protocol: number;
      mode: "live" | "replay" | "fake";
      source: string;
      now: number;
    }
  | { type: "snapshot"; ts: number; state: FeedState }
  | { type: "backlog"; messages: RawMessage[] }
  | { type: "ready"; now: number }
  | ({ type: "msg" } & RawMessage)
  | { type: "status"; now: number; feed: FeedStatus; detail: string; messages: number }
  | { type: "reset"; now: number };

export type FeedStatus = "connecting" | "connected" | "disconnected" | "ended";

export function parseRelayMessage(text: string): RelayMessage | null {
  try {
    const msg = JSON.parse(text) as { type?: unknown };
    if (typeof msg !== "object" || msg === null || typeof msg.type !== "string") return null;
    return msg as RelayMessage;
  } catch {
    return null;
  }
}
