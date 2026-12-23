"use client";

// Owns the simulated festival: runs it on a requestAnimationFrame loop, publishes a
// snapshot for the UI about 10 times a second, and turns events into a readable feed.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createWorld,
  type ChaosAction,
  type LogEvent,
  type PlayerAction,
  type Region,
  type Snapshot,
} from "@festpass/world";
import { describe, type Tone } from "../lib/describe";

export type World = ReturnType<typeof createWorld>;

export interface FeedItem {
  id: number;
  t: number;
  icon: string;
  text: string;
  tone: Tone;
  traceId?: string;
}

/** The latest thing that happened at a gate for one fan (or the thief). */
export interface Outcome {
  ok: boolean;
  region: Region;
  stage: "main" | "vip";
  /** Visual clock when it happened. */
  at: number;
}

export interface WorldApi {
  world: World | null;
  gen: number;
  snap: Snapshot | null;
  feed: FeedItem[];
  outcomes: Map<string, Outcome>;
  thiefSeenAt: number;
  thiefOutcome?: Outcome;
  vclock: number;
  seed: number;
  playing: boolean;
  speed: number;
  playerId: string | null;
  playerMsg: { text: string; at: number } | null;
  setPlaying: (p: boolean) => void;
  setSpeed: (s: number) => void;
  restart: (seed: number) => void;
  act: (a: ChaosAction) => void;
  join: (name: string, emoji: string, region: Region) => void;
  playerAct: (a: PlayerAction) => void;
  onEvent: (fn: (e: LogEvent, vclock: number, speed: number) => void) => () => void;
  onFrame: (fn: (vclock: number) => void) => () => void;
}

const FEED_MAX = 30;

export function useWorld(initialSeed = 42): WorldApi {
  const [seed, setSeed] = useState(initialSeed);
  const [gen, setGen] = useState(0);
  const [nonce, setNonce] = useState(0);
  const [playing, setPlayingState] = useState(true);
  const [speed, setSpeedState] = useState(10);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [playerMsg, setPlayerMsg] = useState<{ text: string; at: number } | null>(null);
  const [, setTick] = useState(0);

  const worldRef = useRef<World | null>(null);
  const playingRef = useRef(true);
  const speedRef = useRef(10);
  const vclockRef = useRef(0);
  const feedRef = useRef<FeedItem[]>([]);
  const feedDirty = useRef(false);
  const feedSeq = useRef(0);
  const outcomesRef = useRef(new Map<string, Outcome>());
  const thiefRef = useRef<{ seenAt: number; outcome?: Outcome }>({ seenAt: -1e9 });
  const eventSubs = useRef(new Set<(e: LogEvent, v: number, s: number) => void>());
  const frameSubs = useRef(new Set<(v: number) => void>());

  // Build a world for the current seed.
  useEffect(() => {
    const w = createWorld({ seed });
    worldRef.current = w;
    vclockRef.current = 0;
    feedRef.current = [];
    outcomesRef.current = new Map();
    thiefRef.current = { seenAt: -1e9 };
    setPlayerId(null);
    setPlayerMsg(null);

    const name = (id?: unknown) => {
      if (typeof id !== "string") return "Someone";
      return w.fans.get(id)?.name ?? id;
    };
    const cutOf = (a: Region, b: Region) => (w.regions[a]?.cut ? a : w.regions[b]?.cut ? b : undefined);

    const push = (e: LogEvent) => {
      const d = describe(e, { name, cutOf });
      if (!d) return;
      feedRef.current.unshift({ id: ++feedSeq.current, t: e.t, traceId: e.traceId, ...d });
      if (feedRef.current.length > FEED_MAX) feedRef.current.length = FEED_MAX;
      feedDirty.current = true;
    };

    const onEv = (e: LogEvent) => {
      const v = vclockRef.current;
      if ((e.kind === "admitted" || e.kind === "rejected") && e.region) {
        const o: Outcome = { ok: e.kind === "admitted", region: e.region, stage: e.stage === "vip" ? "vip" : "main", at: v };
        if (e.actor === "thief") thiefRef.current.outcome = o;
        else if (typeof e.fan === "string") outcomesRef.current.set(e.fan, o);
      } else if (e.kind === "travel" && typeof e.fan === "string") {
        outcomesRef.current.delete(e.fan);
      } else if (e.kind === "thief_strike") {
        thiefRef.current = { seenAt: v };
      }
      for (const fn of eventSubs.current) fn(e, v, speedRef.current);
      push(e);
    };
    // The opening event was logged before we subscribed.
    for (const e of w.events) push(e);
    const off = w.onEvent(onEv);
    setSnap(w.snapshot());
    setFeed([...feedRef.current]);
    setGen((g) => g + 1);
    return () => {
      off();
    };
  }, [seed, nonce]);

  // The animation loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const loop = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const w = worldRef.current;
      if (w) {
        if (playingRef.current) {
          vclockRef.current += dt;
          w.advance(dt * speedRef.current);
        }
        for (const fn of frameSubs.current) fn(vclockRef.current);
        if (now - lastUi > 100) {
          lastUi = now;
          setSnap(w.snapshot());
          if (feedDirty.current) {
            feedDirty.current = false;
            setFeed([...feedRef.current]);
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const setPlaying = useCallback((p: boolean) => {
    playingRef.current = p;
    setPlayingState(p);
  }, []);
  const setSpeed = useCallback((s: number) => {
    speedRef.current = s;
    setSpeedState(s);
  }, []);
  const restart = useCallback((s: number) => {
    setSeed(s);
    setNonce((n) => n + 1);
  }, []);

  const act = useCallback((a: ChaosAction) => {
    worldRef.current?.act(a);
    setTick((t) => t + 1);
  }, []);

  const join = useCallback((name: string, emoji: string, region: Region) => {
    const w = worldRef.current;
    if (!w) return;
    const id = w.join(name, emoji, region);
    setPlayerId(id);
    setPlayerMsg(null);
    setSnap(w.snapshot());
  }, []);

  const playerAct = useCallback(
    (a: PlayerAction) => {
      const w = worldRef.current;
      if (!w || !playerId) return;
      const err = w.playerAct(playerId, a);
      setPlayerMsg(err ? { text: err, at: vclockRef.current } : null);
      setSnap(w.snapshot());
    },
    [playerId],
  );

  const onEvent = useCallback((fn: (e: LogEvent, v: number, s: number) => void) => {
    eventSubs.current.add(fn);
    return () => {
      eventSubs.current.delete(fn);
    };
  }, []);
  const onFrame = useCallback((fn: (v: number) => void) => {
    frameSubs.current.add(fn);
    return () => {
      frameSubs.current.delete(fn);
    };
  }, []);

  return useMemo(
    () => ({
      world: worldRef.current,
      gen,
      snap,
      feed,
      outcomes: outcomesRef.current,
      thiefSeenAt: thiefRef.current.seenAt,
      thiefOutcome: thiefRef.current.outcome,
      vclock: vclockRef.current,
      seed,
      playing,
      speed,
      playerId,
      playerMsg,
      setPlaying,
      setSpeed,
      restart,
      act,
      join,
      playerAct,
      onEvent,
      onFrame,
    }),
    // snap changes ~10x a second and carries everything else along.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gen, snap, feed, seed, playing, speed, playerId, playerMsg, setPlaying, setSpeed, restart, act, join, playerAct, onEvent, onFrame],
  );
}
