// Deterministic runtime: virtual clock, seeded randomness, event queue.
// Same seed => same run, every time.

import type { Address, Envelope, LogEvent, Message, Region, ServiceName } from "@festpass/contracts";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Task {
  t: number;
  seq: number;
  fn: () => void;
}

export class Clock {
  now = 0;
  private seq = 0;
  private queue: Task[] = [];

  schedule(delay: number, fn: () => void): void {
    const task = { t: this.now + Math.max(0, delay), seq: this.seq++, fn };
    // binary insert, ordered by (t, seq)
    let lo = 0;
    let hi = this.queue.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const q = this.queue[mid];
      if (q.t < task.t || (q.t === task.t && q.seq < task.seq)) lo = mid + 1;
      else hi = mid;
    }
    this.queue.splice(lo, 0, task);
  }

  /** Run the next task if it is due by `until`. Returns false when there is none. */
  runNext(until: number): boolean {
    if (!this.queue.length || this.queue[0].t > until) return false;
    const task = this.queue.shift()!;
    this.now = task.t;
    task.fn();
    return true;
  }

  /** Run every task due up to time `until`. */
  runUntil(until: number): void {
    while (this.queue.length && this.queue[0].t <= until) {
      const task = this.queue.shift()!;
      this.now = task.t;
      task.fn();
    }
    this.now = until;
  }
}

/** What a service can do while handling one message. */
export interface ServiceCtx {
  region: Region;
  now(): number;
  rng(): number;
  newId(prefix: string): string;
  /** Send a reply or follow-up. Keeps the same trace. */
  send(to: Address, msg: Message): void;
  log(kind: string, data?: Record<string, unknown>): void;
}

export interface Service {
  name: ServiceName;
  handle(env: Envelope, ctx: ServiceCtx): void;
  /** Read-only view for dashboards. */
  inspect(): Record<string, unknown>;
}

export type EventSink = (e: LogEvent) => void;
