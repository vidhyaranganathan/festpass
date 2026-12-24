"use client";

// Owns one run of the company: moves time forward on each frame and publishes a view about 10 times a second.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  openCompany,
  type CompanySnapshot,
  type Flaw,
  type RuleId,
  type RunResult,
  type Setup,
  type Stats,
  type TroubleAction,
  type TroubleLevel,
} from "@festpass/company";
import { describe, type FeedLine } from "./describe";

export const RUN_MS = 20 * 60_000;

export interface Choices {
  seed: number;
  setup: Setup;
  trouble: TroubleLevel;
  flaw: Flaw | "";
}

export interface CompanyView {
  snap: CompanySnapshot;
  stats: Stats;
  counts: Record<RuleId, number>;
  lastViolation?: string;
  rogue?: string;
  feed: FeedLine[];
  over: boolean;
}

const FEED_MAX = 40;

export function useCompany(choices: Choices) {
  const { seed, setup, trouble, flaw } = choices;
  const run = useRef<RunResult | null>(null);
  const feed = useRef<FeedLine[]>([]);
  const [view, setView] = useState<CompanyView | null>(null);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(10);
  const [round, setRound] = useState(0);

  const publish = useCallback(() => {
    const r = run.current;
    if (!r) return;
    setView({
      snap: r.company.snapshot(),
      stats: { ...r.stats },
      counts: { ...r.referee.counts },
      lastViolation: r.referee.violations.at(-1)?.message,
      rogue: r.company.rogueId,
      feed: [...feed.current],
      over: r.company.clock.now >= RUN_MS,
    });
  }, []);

  /** Returns false once the day is over. */
  const advance = useCallback((ms: number) => {
    const r = run.current;
    if (!r) return false;
    const left = RUN_MS - r.company.clock.now;
    if (left <= 0) return false;
    r.company.advance(Math.min(ms, left));
    if (ms >= left) r.referee.finish(RUN_MS);
    return true;
  }, []);

  useEffect(() => {
    const r = openCompany({ seed, setup, trouble, flaws: flaw ? [flaw] : [] });
    run.current = r;
    feed.current = [];
    let id = 0;
    const stop = r.company.onEvent((e) => {
      const line = describe(e, r.company.rogueId);
      if (line) feed.current = [{ ...line, id: id++, t: e.t }, ...feed.current].slice(0, FEED_MAX);
    });
    publish();
    return () => {
      stop();
    };
  }, [seed, setup, trouble, flaw, round, publish]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let shown = 0;
    const loop = (now: number) => {
      // A background tab stops drawing. Don't try to catch up all at once.
      const moved = advance(Math.min(now - last, 100) * speed);
      last = now;
      if (moved && now - shown > 100) {
        shown = now;
        publish();
      } else if (!moved && shown) {
        shown = 0;
        publish();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, advance, publish]);

  return {
    view,
    playing,
    setPlaying,
    speed,
    setSpeed,
    restart: () => setRound((n) => n + 1),
    skipToEnd: () => {
      advance(RUN_MS);
      publish();
    },
    act: (a: TroubleAction) => {
      run.current?.company.act(a);
      publish();
    },
  };
}
