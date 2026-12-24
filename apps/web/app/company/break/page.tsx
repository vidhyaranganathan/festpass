"use client";

import { useEffect, useState } from "react";
import { runCompany, type Flaw, type RuleId } from "@festpass/company";
import { FLAW, RULE } from "../words";
import css from "./break.module.css";

const DAYS = 30;

/** Plant a bug, run 30 days for real in the browser, and see whether the referee notices. */
export default function BreakPage() {
  const [flaw, setFlaw] = useState<Flaw>("never-stops-trusting");
  const [bumpy, setBumpy] = useState(false);
  const [days, setDays] = useState<RuleId[][]>([]);

  useEffect(() => {
    setDays([]);
    let day = 0;
    let frame = 0;
    const next = () => {
      const { referee } = runCompany({ seed: ++day, trouble: bumpy ? 1 : 0, flaws: [flaw] });
      const broken = (Object.keys(RULE) as RuleId[]).filter((r) => referee.counts[r] > 0);
      setDays((old) => [...old, broken]);
      if (day < DAYS) frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [flaw, bumpy]);

  const caught = days.filter((d) => d.length > 0).length;
  const done = days.length === DAYS;

  return (
    <div className={css.break}>
      <h1>Plant a bug. Will the referee notice?</h1>

      <div className={css.bugs} role="group" aria-label="Bugs">
        {(Object.keys(FLAW) as Flaw[]).map((f) => (
          <button key={f} aria-pressed={flaw === f} onClick={() => setFlaw(f)}>
            <span className="emoji" aria-hidden>
              {FLAW[f].icon}
            </span>
            {FLAW[f].name}
          </button>
        ))}
      </div>

      <section className={css.result}>
        <div className={css.weather} role="group" aria-label="Network">
          <button className="btn" aria-pressed={!bumpy} onClick={() => setBumpy(false)}>
            ☀️ Calm
          </button>
          <button className="btn" aria-pressed={bumpy} onClick={() => setBumpy(true)}>
            🌧️ Bumpy
          </button>
        </div>

        <div className={css.days} role="img" aria-label={`${caught} of ${days.length} days caught`}>
          {Array.from({ length: DAYS }, (_, i) => (
            <i key={i} className={days[i] === undefined ? undefined : days[i].length ? css.caught : css.missed}>
              {days[i]?.length ? "🚨" : ""}
            </i>
          ))}
        </div>

        <p className={css.verdict} aria-live="polite">
          {!done ? "Running 30 days…" : caught ? `Caught on ${caught} of ${DAYS} days` : "Every day looks fine. The bug is still there."}
        </p>
        {done && !caught && !bumpy && (
          <button className="btn primary" onClick={() => setBumpy(true)}>
            🌧️ Now shake the network
          </button>
        )}
      </section>

      <ul className={css.rules} aria-label="The referee's rules">
        {(Object.keys(RULE) as RuleId[]).map((r) => {
          const hit = days.some((d) => d.includes(r));
          return (
            <li key={r} className={hit ? css.hit : undefined}>
              <span className="emoji" aria-hidden>
                {RULE[r].icon}
              </span>
              {RULE[r].name}
              <b>{hit ? "Broken" : done ? "OK" : ""}</b>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
