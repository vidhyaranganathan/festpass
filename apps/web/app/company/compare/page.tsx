"use client";

import { useState } from "react";
import { SETUPS } from "@festpass/company";
import results from "../results.json";
import { SETUP } from "../words";
import css from "./compare.module.css";

const TROUBLE = ["Calm", "Bumpy", "Stormy"] as const;

/** Average day over 200 runs. Each dot is one thing the rogue did with a cancelled login. */
export default function ComparePage() {
  const [trouble, setTrouble] = useState(2);
  return (
    <div className={css.compare}>
      <h1>How much gets through after a cancel?</h1>
      <div className={css.weather} role="group" aria-label="Network">
        {TROUBLE.map((t, i) => (
          <button key={t} className="btn" aria-pressed={trouble === i} onClick={() => setTrouble(i)}>
            <span aria-hidden>{["☀️", "🌧️", "⛈️"][i]}</span> {t}
          </button>
        ))}
      </div>
      <p className={css.key}>
        <i className={css.dot} /> One rogue move with a cancelled login, on an average day
      </p>

      <div className={css.lanes}>
        {SETUPS.map((s) => {
          const row = results.rows.find((r) => r.setup === s && r.trouble === trouble)!;
          const leaks = row.rogueAfter / results.seeds;
          const jobs = Math.round((100 * row.jobsClosed) / row.jobsOpened);
          return (
            <section key={s} className={css.lane}>
              <h2>
                <span className="emoji" aria-hidden>
                  {SETUP[s].icon}
                </span>{" "}
                {SETUP[s].name}
              </h2>
              <strong>{leaks > 0 && leaks < 0.5 ? "<1" : Math.round(leaks)}</strong>
              <div className={css.dots} aria-hidden key={trouble}>
                {Array.from({ length: Math.round(leaks) }, (_, i) => (
                  <i key={i} className={css.dot} style={{ animationDelay: `${i * 12}ms` }} />
                ))}
                {Math.round(leaks) === 0 && <span>🔒</span>}
              </div>
              <p>
                <span className={css.meter} aria-hidden>
                  <i style={{ width: `${jobs}%` }} />
                </span>
                {jobs}% of jobs done
              </p>
            </section>
          );
        })}
      </div>

      <details>
        <summary>All the numbers</summary>
        <table>
          <thead>
            <tr>
              <th>Setup</th>
              <th>Network</th>
              <th>Got through</th>
              <th>Jobs</th>
              <th>Clean days</th>
            </tr>
          </thead>
          <tbody>
            {results.rows.map((r) => (
              <tr key={r.setup + r.trouble}>
                <td>{SETUP[r.setup as keyof typeof SETUP].name}</td>
                <td>{TROUBLE[r.trouble]}</td>
                <td>{(r.rogueAfter / results.seeds).toFixed(2)}</td>
                <td>{Math.round((100 * r.jobsClosed) / r.jobsOpened)}%</td>
                <td>
                  {r.cleanRuns}/{results.seeds}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
