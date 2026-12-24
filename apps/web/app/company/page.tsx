"use client";

import Link from "next/link";
import { useState } from "react";
import { SETUPS, type Setup } from "@festpass/company";
import { Office } from "./Office";
import { Scenery } from "./Scenery";
import { useStory } from "./useStory";
import { nameOf, SETUP } from "./words";
import css from "./watch.module.css";

/** A day with a good story in it. */
const FIRST_SEED = 27;

export default function WatchPage() {
  const [seed, setSeed] = useState(FIRST_SEED);
  const [setup, setSetup] = useState<Setup>("tell-once");
  const [started, setStarted] = useState(false);
  const { scene, playing, setPlaying, again, toggleCut } = useStory({ seed, setup });
  if (!scene) return null;

  const { snap, stats, caption, over } = scene;
  const rogue = snap.agents.find((a) => a.mode === "rogue");
  const tryNext: Setup = setup === "check-in" ? "tell-once" : "check-in";
  const start = () => {
    setStarted(true);
    setPlaying(true);
  };

  return (
    <div className={css.watch}>
      <div className={css.top}>
        <p className={`${css.caption} ${css[caption.tone]}`} aria-live="polite">
          {caption.text}
        </p>
        <p className={`${css.score} ${stats.rogueAfter ? css.leaking : ""}`}>
          <strong>{stats.rogueAfter}</strong>
          <span>got through after the cancel</span>
        </p>
      </div>

      <div className={css.stage}>
        <Scenery offices={snap.offices} fx={scene.fx} />
        {snap.offices.map((o) => (
          <Office key={o.name} office={o} onToggle={() => toggleCut(o.name)} disabled={!started || over} />
        ))}
        <Scenery.People agents={snap.agents} fx={scene.fx} />

        {!started && (
          <div className={css.cover}>
            <h1>One of these seven AI agents will go rogue</h1>
            <p>Can the company lock it out?</p>
            <button className="btn primary" onClick={start}>
              ▶ Start the day
            </button>
          </div>
        )}
        {over && (
          <div className={css.cover}>
            <span className={css.verdict} aria-hidden>
              {stats.rogueAfter ? "🚨" : "🔒"}
            </span>
            <h1>
              {stats.rogueAfter
                ? `${rogue ? nameOf(rogue.id) : "The rogue"} got through ${stats.rogueAfter} times after being cancelled`
                : "Nothing got through after the cancel"}
            </h1>
            <button className="btn primary" onClick={() => { setSetup(tryNext); setPlaying(true); }}>
              {SETUP[tryNext].icon} Same day, with “{SETUP[tryNext].name}”
            </button>
            <button className="btn" onClick={() => { setSeed(seed + 1); setPlaying(true); }}>
              New day
            </button>
            <Link href="/company/compare">Compare all three</Link>
          </div>
        )}
      </div>

      <div className={css.controls}>
        <div className={css.progress} role="progressbar" aria-label="Time of day" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(scene.progress * 100)}>
          <i style={{ width: `${scene.progress * 100}%` }} />
        </div>
        <div className={css.setups} role="group" aria-label="How cancelled logins are handled">
          {SETUPS.map((s) => (
            <button key={s} aria-pressed={setup === s} onClick={() => setSetup(s)}>
              <span className="emoji" aria-hidden>
                {SETUP[s].icon}
              </span>
              {SETUP[s].name}
            </button>
          ))}
        </div>
        <p className={css.how}>{SETUP[setup].how}</p>
        <div className={css.play}>
          <button className="btn" onClick={() => setPlaying(!playing)} disabled={!started || over}>
            {playing ? "⏸ Pause" : "▶ Play"}
          </button>
          <button className="btn" onClick={() => { setStarted(true); again(); }}>
            ↺ Again
          </button>
        </div>
        <p className={css.hint}>Tap an office to cut it off</p>
      </div>
    </div>
  );
}
