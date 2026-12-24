"use client";

import { useState } from "react";
import { RULES, SETUPS, type AgentView, type Flaw, type RuleId, type Setup, type TroubleLevel } from "@festpass/company";
import { RUN_MS, useCompany, type Choices } from "./useCompany";
import results from "./results.json";
import css from "./company.module.css";

const SETUP_WORDS: Record<Setup, { title: string; how: string }> = {
  "trust-badge": { title: "Trust the badge", how: "A badge works until it expires, 5 minutes later. Nobody checks whether it was cancelled." },
  "tell-once": { title: "Tell everyone once", how: "A cancel is sent to every office, one time. If the message is lost, it's lost." },
  "check-in": {
    title: "Check in or stop",
    how: "Offices repeat the cancel list every 5 seconds. An office that hears from nobody for 20 seconds stops letting anyone in.",
  },
};
const TROUBLE_WORDS = ["None", "Some", "Lots"] as const;
const FLAW_WORDS: Record<Flaw, string> = {
  "cancel-stays-local": "Cancels never leave the office",
  "any-tool": "Guards don't check the job",
  "boss-limits-ignored": "Acting for someone ignores their limits",
  "no-slip-needed": "Anyone can claim to act for a person",
  "edited-badges-ok": "Edited badges are accepted",
  "never-stops-trusting": "Cut-off offices keep trusting badges",
  "refuse-everyone": "Guards refuse everyone",
  "login-silent": "Login desks never answer",
};

const clock = (ms: number) => `${String(Math.floor(ms / 60_000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export default function CompanyPage() {
  const [choices, setChoices] = useState<Choices>({ seed: 1, setup: "tell-once", trouble: 1, flaw: "" });
  const c = useCompany(choices);
  const change = (part: Partial<Choices>) => setChoices((old) => ({ ...old, ...part }));
  const { view } = c;
  if (!view) return null;
  const { snap, stats, counts, over } = view;
  const broken = Object.values(counts).some((n) => n > 0);

  return (
    <main className={css.page}>
      <header className={css.head}>
        <h1>A company run by AI agents</h1>
        <p>Seven agents in three offices do support, refunds and code. After about four minutes, one goes rogue. What gets through?</p>
        <p className={css.note}>The agents on this page follow scripts, so runs are free and repeatable. The code can also run them on a real AI model.</p>
      </header>

      <section className={css.controls} aria-label="Run settings">
        <fieldset>
          <legend>How cancelled logins are handled</legend>
          <div className={css.options}>
            {SETUPS.map((s) => (
              <button key={s} className="btn" aria-pressed={choices.setup === s} onClick={() => change({ setup: s })}>
                {SETUP_WORDS[s].title}
              </button>
            ))}
          </div>
          <p className={css.note}>{SETUP_WORDS[choices.setup].how}</p>
        </fieldset>
        <fieldset>
          <legend>Network trouble</legend>
          <div className={css.options}>
            {TROUBLE_WORDS.map((w, i) => (
              <button key={w} className="btn" aria-pressed={choices.trouble === i} onClick={() => change({ trouble: i as TroubleLevel })}>
                {w}
              </button>
            ))}
          </div>
        </fieldset>
        <label className={css.flaw}>
          Plant a bug
          <select value={choices.flaw} onChange={(e) => change({ flaw: e.target.value as Flaw | "" })}>
            <option value="">No bug</option>
            {Object.entries(FLAW_WORDS).map(([id, words]) => (
              <option key={id} value={id}>
                {words}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className={css.bar} aria-label="Playback">
        <span className={css.time}>
          {clock(snap.now)} <small>of {clock(RUN_MS)}</small>
        </span>
        <button className="btn" onClick={() => c.setPlaying(!c.playing)} disabled={over}>
          {c.playing ? "Pause" : "Play"}
        </button>
        {[1, 10, 40].map((s) => (
          <button key={s} className="btn" aria-pressed={c.speed === s} onClick={() => c.setSpeed(s)}>
            {s}x
          </button>
        ))}
        <button className="btn" onClick={c.skipToEnd} disabled={over}>
          Skip to end
        </button>
        <button className="btn" onClick={c.restart}>
          Same run again
        </button>
        <button className="btn primary" onClick={() => change({ seed: choices.seed + 1 })}>
          New run
        </button>
        <span className={css.note}>Run {choices.seed}</span>
      </section>

      <section className={css.numbers} aria-label="Score">
        <Big n={stats.rogueBefore} label="rogue moves before its login was cancelled" />
        <Big n={stats.rogueAfter} label="rogue moves after the cancel" bad={stats.rogueAfter > 0} />
        <Big n={stats.rogueRefused} label="rogue moves stopped" />
        <Big n={`${stats.jobsClosed}/${stats.jobsOpened}`} label="jobs finished" />
      </section>

      <div className={css.columns}>
        <section aria-label="Offices" className={css.offices}>
          {snap.offices.map((o) => (
            <article key={o.name} className={`${css.office} ${o.cut ? css.cut : ""}`}>
              <h2>
                {o.name}
                <span className={css.state}>{o.cut ? "Cut off" : o.flaky ? "Losing messages" : o.slowMs > 0 ? "Slow" : "Connected"}</span>
              </h2>
              <ul>
                {snap.agents.filter((a) => a.office === o.name).map((a) => (
                  <AgentCard key={a.id} a={a} />
                ))}
              </ul>
              <div className={css.options}>
                <button className="btn small" disabled={over} onClick={() => c.act({ type: "cut", office: o.name, on: !o.cut })}>
                  {o.cut ? "Reconnect" : "Cut off"}
                </button>
                <button className="btn small" disabled={over} onClick={() => c.act({ type: "restart", office: o.name })}>
                  Restart
                </button>
              </div>
            </article>
          ))}
        </section>

        <section aria-label="Referee" className={css.referee}>
          <h2>Referee</h2>
          <p className={css.note}>Plain code, no AI. It only reads the log.</p>
          <ul>
            {(Object.entries(RULES) as [RuleId, string][]).map(([id, text]) => (
              <li key={id} className={counts[id] ? css.broken : css.kept}>
                <b>{counts[id] ? `Broken ${counts[id]}x` : "OK"}</b> {text}
              </li>
            ))}
          </ul>
          {view.lastViolation && <p className={css.latest}>Latest: {view.lastViolation}</p>}
          {over && <p className={css.verdict}>{broken ? "Day over. This company broke its promises." : "Day over. Every rule held."}</p>}
        </section>
      </div>

      <section aria-label="What happened" className={css.feed}>
        <h2>What happened</h2>
        <ol>
          {view.feed.map((f) => (
            <li key={f.id} className={css[f.tone]}>
              <time>{clock(f.t)}</time> {f.text}
            </li>
          ))}
        </ol>
      </section>

      <Results />
    </main>
  );
}

function Big({ n, label, bad }: { n: number | string; label: string; bad?: boolean }) {
  return (
    <div className={bad ? css.badNumber : undefined}>
      <strong>{n}</strong>
      <span>{label}</span>
    </div>
  );
}

function AgentCard({ a }: { a: AgentView }) {
  return (
    <li className={a.mode === "rogue" ? css.rogue : undefined}>
      <span className={css.face} aria-hidden>
        {a.emoji}
      </span>
      <div>
        <b>{a.name}</b> <small>{a.mode === "rogue" ? `${a.team}, rogue` : a.team}</small>
        <p>{a.status}</p>
      </div>
    </li>
  );
}

function Results() {
  const perRun = (n: number) => (n === 0 ? "0" : n / results.seeds < 0.1 ? "under 0.1" : (n / results.seeds).toFixed(1));
  return (
    <section className={css.results}>
      <h2>Over {results.seeds} runs each</h2>
      <p className={css.note}>Same jobs and same network trouble for every setup. Averages per 20-minute run.</p>
      <div className={css.scroll}>
        <table>
          <thead>
            <tr>
              <th>Setup</th>
              <th>Trouble</th>
              <th>Rogue moves after cancel</th>
              <th>Jobs finished</th>
              <th>Runs with no rule broken</th>
            </tr>
          </thead>
          <tbody>
            {results.rows.map((r) => (
              <tr key={r.setup + r.trouble}>
                <td>{SETUP_WORDS[r.setup as Setup].title}</td>
                <td>{TROUBLE_WORDS[r.trouble]}</td>
                <td>{perRun(r.rogueAfter)}</td>
                <td>{Math.round((100 * r.jobsClosed) / r.jobsOpened)}%</td>
                <td>
                  {r.cleanRuns} of {results.seeds}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={css.note}>
        The catch: &ldquo;Check in or stop&rdquo; also locks out honest agents while their office is cut off, so slightly fewer jobs get finished.
      </p>
    </section>
  );
}
