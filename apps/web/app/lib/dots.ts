// Turns message events into dots that glide across the map.
// Real hops last a few virtual milliseconds, far too fast to see, so each dot gets
// a minimum on-screen time that still grows with the real delay (lag looks slower).
// Dots in the same request chain wait for the hop before them, so cause comes before effect.

import type { LogEvent, Region } from "@festpass/world";
import { bendCtrl, quad, type Pt } from "./geometry";
import { dotKind, type DotKind } from "./theme";

export interface Resolver {
  /** Point on the map for an address, or undefined if it cannot be placed. */
  at: (addr: string) => { p: Pt; region: Region } | undefined;
  /** Control point of the sync link between two regions. */
  link: (a: Region, b: Region) => Pt | undefined;
}

interface Dot {
  a: Pt;
  b: Pt;
  c: Pt;
  start: number;
  end: number;
  kind: DotKind;
  /** Lost on the way: burst at this fraction of the path. */
  dieAt?: number;
  small: boolean;
}

interface Puff {
  p: Pt;
  start: number;
}

export interface DrawDot {
  x: number;
  y: number;
  kind: DotKind;
  small: boolean;
  alpha: number;
}
export interface DrawPuff {
  x: number;
  y: number;
  k: number;
}

const MAX_DOTS = 140;
const PUFF_MS = 750;

export class DotEngine {
  private dots: Dot[] = [];
  private puffs: Puff[] = [];
  private chains = new Map<string, { to: string; end: number }[]>();

  clear() {
    this.dots = [];
    this.puffs = [];
    this.chains.clear();
  }

  add(e: LogEvent, now: number, speed: number, R: Resolver) {
    if (e.kind !== "msg" && e.kind !== "msg_dropped") return;
    const from = String(e.from);
    const to = String(e.to);
    const A = from === "admin" ? R.at("admin") : R.at(from);
    const B = R.at(to);
    if (!A || !B) return;

    const dropped = e.kind === "msg_dropped";
    const cross = A.region !== B.region && from !== "admin";
    const virtual = dropped ? (cross ? 120 : 30) : e.t - Number(e.sentAt ?? e.t);
    const fanHop = from.startsWith("fan/") || to.startsWith("fan/") || from === "thief" || to === "thief";
    const floor = cross ? 520 : fanHop || from === "admin" ? 460 : 300;
    const dur = Math.min(2600, Math.max(virtual / speed, floor + 0.6 * virtual));

    // Wait for the hop that caused this one.
    const trace = e.traceId ?? "";
    let start = now;
    const chain = this.chains.get(trace);
    if (chain) for (const h of chain) if (h.to === from && h.end > start && h.end - now < 4000) start = h.end;
    if (trace) {
      const list = chain ?? [];
      list.push({ to, end: start + dur });
      if (list.length > 40) list.shift();
      this.chains.set(trace, list);
    }

    if (this.dots.length >= MAX_DOTS && !dropped) return;

    const c = cross ? R.link(A.region, B.region) ?? bendCtrl(A.p, B.p) : bendCtrl(A.p, B.p);
    const kind = dotKind(String(e.type));
    const small = kind === "sync" && !cross;
    this.dots.push({
      a: A.p,
      b: B.p,
      c,
      start,
      end: start + dur,
      kind,
      small,
      dieAt: dropped ? (e.reason === "festival wifi" ? 0.6 : 0.22) : undefined,
    });
  }

  frame(now: number): { dots: DrawDot[]; puffs: DrawPuff[] } {
    const out: DrawDot[] = [];
    const keep: Dot[] = [];
    for (const d of this.dots) {
      if (now < d.start) {
        keep.push(d);
        continue;
      }
      const t = (now - d.start) / (d.end - d.start);
      if (d.dieAt !== undefined && t >= d.dieAt) {
        this.puffs.push({ p: quad(d.a, d.c, d.b, d.dieAt), start: now });
        continue;
      }
      if (t >= 1) continue;
      keep.push(d);
      const p = quad(d.a, d.c, d.b, ease(t));
      const alpha = Math.min(1, t * 6, (1 - t) * 8);
      out.push({ x: p.x, y: p.y, kind: d.kind, small: d.small, alpha });
    }
    this.dots = keep;
    this.puffs = this.puffs.filter((p) => now - p.start < PUFF_MS);
    if (this.chains.size > 400) {
      for (const [k, v] of this.chains) if (v.every((h) => h.end < now)) this.chains.delete(k);
    }
    return { dots: out, puffs: this.puffs.map((p) => ({ x: p.p.x, y: p.p.y, k: (now - p.start) / PUFF_MS })) };
  }
}

function ease(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
