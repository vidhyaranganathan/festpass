"use client";

// Plays one day at the company as a story: moves time forward on each frame, turns events into
// things that fly around the scene, and stops for a moment when something important happens.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EMPLOYEES,
  OFFICES,
  openCompany,
  type CancelTarget,
  type CompanyEvent,
  type CompanySnapshot,
  type Office,
  type RuleId,
  type RunResult,
  type Setup,
  type Stats,
} from "@festpass/company";
import { nameOf, TOOL_ICON } from "./words";

const DAY_MS = 20 * 60_000;
/** Skip the quiet morning. */
const START_MS = 3.5 * 60_000;
const SPEED = 10;
const PAUSE_MS = 2_400;
const FX_MS = 1_500;

export interface Fx {
  id: number;
  kind: "leak" | "stopped" | "work" | "told" | "lost";
  icon: string;
  office: Office;
  /** Which agent it belongs to, for effects that start at an agent. */
  agent?: string;
  /** Where a message came from. */
  from?: Office;
  bornAt: number;
}

export interface Scene {
  snap: CompanySnapshot;
  stats: Stats;
  counts: Record<RuleId, number>;
  caption: { text: string; tone: "calm" | "bad" | "good" };
  fx: Fx[];
  /** 0 to 1 */
  progress: number;
  over: boolean;
}

export function useStory({ seed, setup }: { seed: number; setup: Setup }) {
  const run = useRef<RunResult | null>(null);
  const fx = useRef<Fx[]>([]);
  const caption = useRef<Scene["caption"]>({ text: "", tone: "calm" });
  const pausedUntil = useRef(0);
  const [scene, setScene] = useState<Scene | null>(null);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(0);

  const publish = useCallback(() => {
    const r = run.current;
    if (!r) return;
    const now = performance.now();
    fx.current = fx.current.filter((f) => now - f.bornAt < FX_MS);
    const t = r.company.clock.now;
    setScene({
      snap: r.company.snapshot(),
      stats: { ...r.stats },
      counts: { ...r.referee.counts },
      caption: caption.current,
      fx: [...fx.current],
      progress: (t - START_MS) / (DAY_MS - START_MS),
      over: t >= DAY_MS,
    });
  }, []);

  useEffect(() => {
    const r = openCompany({ seed, setup, trouble: 1 });
    r.company.advance(START_MS);
    run.current = r;
    fx.current = [];
    pausedUntil.current = 0;
    caption.current = { text: "A normal day at work", tone: "calm" };

    let nextId = 0;
    let leaks = r.stats.rogueAfter;
    const told = new Set<string>();
    const add = (f: Omit<Fx, "id" | "bornAt">) => fx.current.push({ ...f, id: nextId++, bornAt: performance.now() });
    const say = (text: string, tone: Scene["caption"]["tone"]) => {
      caption.current = { text, tone };
    };
    /** Stop time the first time this happens, so there is time to see it. */
    const moment = (key: string) => {
      if (told.has(key)) return;
      told.add(key);
      pausedUntil.current = performance.now() + PAUSE_MS;
    };
    const cutOffices = () => r.company.snapshot().offices.filter((o) => o.cut).map((o) => o.name);

    const onEvent = (e: CompanyEvent) => {
      const rogue = r.company.rogueId;
      switch (e.kind) {
        case "went_rogue":
          say(`${nameOf(e.employee)} just went rogue. Nobody knows.`, "bad");
          return moment("rogue");
        case "login_stolen":
          say(`${nameOf(e.employee)} stole ${nameOf(e.from)}'s login`, "bad");
          return moment("stolen");
        case "tool_ran": {
          const icon = TOOL_ICON[e.tool as string];
          if (e.actor !== rogue) return add({ kind: "work", icon, office: e.office!, agent: e.actor });
          add({ kind: "leak", icon, office: e.office!, agent: e.actor });
          if (r.stats.rogueAfter > leaks) {
            leaks = r.stats.rogueAfter;
            say(`That login was cancelled, but ${e.office} let ${nameOf(e.actor)} in`, "bad");
            moment("leak");
          }
          return;
        }
        case "refused":
          if (e.actor === rogue) add({ kind: "stopped", icon: "🛡️", office: e.office!, agent: e.actor });
          return;
        case "cancel_ordered": {
          const target = e.target as CancelTarget;
          const who = target.kind === "login" ? `cancels ${nameOf(target.employee)}'s login` : `blocks ${nameOf(target.id)} for good`;
          const cut = cutOffices();
          say(`Vera ${who}${cut.length ? `. ${cut.join(" and ")} can't hear it.` : ""}`, "good");
          for (const o of OFFICES) {
            if (o === e.office) continue;
            const lost = cut.includes(o) || cut.includes(e.office!);
            add({ kind: lost ? "lost" : "told", icon: "🚫", office: o, from: e.office });
          }
          return moment(target.kind);
        }
        case "trouble":
          if (e.type === "cut") say(e.on ? `${e.office} is cut off` : `${e.office} is back online`, "calm");
          if (e.type === "restart") say(`${e.office} restarted`, "calm");
      }
    };
    // Only what happens from here on. Earlier events were part of the skipped morning.
    let live = false;
    const stop = r.company.onEvent((e) => live && onEvent(e));
    live = true;
    publish();
    return () => {
      stop();
    };
  }, [seed, setup, round, publish]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let shown = 0;
    let locked = new Set<Office>();
    const loop = (now: number) => {
      const r = run.current;
      const step = Math.min(now - last, 100) * SPEED;
      last = now;
      if (r && now >= pausedUntil.current && r.company.clock.now < DAY_MS) {
        const left = DAY_MS - r.company.clock.now;
        r.company.advance(Math.min(step, left));
        if (step >= left) r.referee.finish(DAY_MS);
      }
      if (r && now - shown > 80) {
        shown = now;
        const closed = r.company.snapshot().offices.filter((o) => o.locked).map((o) => o.name);
        for (const o of closed) {
          if (!locked.has(o)) caption.current = { text: `${o} lost touch, so it locked its doors`, tone: "good" };
        }
        locked = new Set(closed);
        publish();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, publish]);

  return {
    scene,
    playing,
    setPlaying,
    again: () => {
      setRound((n) => n + 1);
      setPlaying(true);
    },
    /** Cut an office off, or reconnect it. */
    toggleCut: (office: Office) => {
      const r = run.current;
      const o = r?.company.snapshot().offices.find((x) => x.name === office);
      if (!r || !o) return;
      r.company.act({ type: "cut", office, on: !o.cut });
      publish();
    },
  };
}

export const homeOf = (id: string) => EMPLOYEES.find((e) => e.id === id)!.office;
