/**
 * Delay buffer: messages are stored with their receive time and only applied
 * once `ts <= now - delay`.
 *
 * The buffer keeps a `base` state (everything older than the retention window)
 * plus all newer messages. Moving the cutoff forward applies messages
 * incrementally; moving it backward (delay increased) rebuilds the view from
 * `base`. Both paths run the same pure reducer, so changing the delay never
 * loses data and the result is always identical to applying exactly the
 * messages up to the cutoff.
 */
import type { FeedMessage } from "./types";

export type Reducer<S> = (state: S, msg: FeedMessage) => S;

export class DelayBuffer<S> {
  private base: S;
  private messages: FeedMessage[] = [];
  private applied = 0;
  private view: S;
  private cutoff = -Infinity;
  /** Generation counter, increases whenever the view changes. */
  version = 0;

  private readonly reducer: Reducer<S>;

  constructor(reducer: Reducer<S>, initial: S) {
    this.reducer = reducer;
    this.base = initial;
    this.view = initial;
  }

  /** Replace everything with a new base state (e.g. relay snapshot). */
  reset(base: S): void {
    this.base = base;
    this.view = base;
    this.messages = [];
    this.applied = 0;
    this.cutoff = -Infinity;
    this.version++;
  }

  /** Add a message. Out-of-order timestamps are inserted in order. */
  push(msg: FeedMessage): void {
    const list = this.messages;
    if (list.length === 0 || list[list.length - 1]!.ts <= msg.ts) {
      list.push(msg);
    } else {
      // binary search for the first message with ts > msg.ts
      let lo = 0;
      let hi = list.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid]!.ts <= msg.ts) lo = mid + 1;
        else hi = mid;
      }
      list.splice(lo, 0, msg);
      if (lo < this.applied) {
        // landed in the already applied part: rebuild on next advance
        this.applied = 0;
        this.view = this.base;
        this.cutoff = -Infinity;
      }
    }
  }

  /** Apply all messages with `ts <= cutoff`. Returns true if the view changed. */
  advance(cutoff: number): boolean {
    let changed = false;
    if (cutoff < this.cutoff && this.applied > 0) {
      const last = this.messages[this.applied - 1]!;
      if (last.ts > cutoff) {
        this.view = this.base;
        this.applied = 0;
        changed = true;
      }
    }
    this.cutoff = cutoff;
    const list = this.messages;
    let view = this.view;
    let i = this.applied;
    while (i < list.length && list[i]!.ts <= cutoff) {
      view = this.reducer(view, list[i]!);
      i++;
    }
    if (i !== this.applied) changed = true;
    this.applied = i;
    this.view = view;
    if (changed) this.version++;
    return changed;
  }

  /**
   * Fold applied messages older than `before` into the base state to bound
   * memory. Only messages that can never be "un-applied" again (because the
   * delay cannot exceed its maximum) should be compacted.
   */
  compact(before: number): void {
    const list = this.messages;
    let n = 0;
    let base = this.base;
    while (n < this.applied && list[n]!.ts < before) {
      base = this.reducer(base, list[n]!);
      n++;
    }
    if (n === 0) return;
    this.base = base;
    list.splice(0, n);
    this.applied -= n;
  }

  get state(): S {
    return this.view;
  }

  get pending(): number {
    return this.messages.length - this.applied;
  }

  get size(): number {
    return this.messages.length;
  }

  get newestTs(): number | null {
    const last = this.messages[this.messages.length - 1];
    return last ? last.ts : null;
  }

  get appliedTs(): number | null {
    const last = this.messages[this.applied - 1];
    return last ? last.ts : null;
  }
}
