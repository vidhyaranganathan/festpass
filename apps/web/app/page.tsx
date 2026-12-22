"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createWorld,
  RULES,
  REGIONS,
  type ChaosAction,
  type LogEvent,
  type Region,
  type RuleId,
  type Snapshot,
} from "@festpass/world";

type World = ReturnType<typeof createWorld>;

const SPEEDS = [1, 10, 60];
const LAG_STEPS = [0, 500, 2000];
const RULE_IDS = Object.keys(RULES) as RuleId[];
const REGION_FLAGS: Record<Region, string> = { US: "🗽", EU: "🏰", APAC: "🏯" };

const KEY_HEX: Record<string, string> = {
  red: "#ff4d6d",
  blue: "#4da3ff",
  green: "#3ddc84",
  gold: "#ffd23f",
  purple: "#b46bff",
  orange: "#ff9f1c",
  pink: "#ff70c8",
  teal: "#2ee6d6",
};

const AUTH0_MAP: [string, string][] = [
  ["🎟️ Wristband", "Access token"],
  ["🧾 Voucher", "Refresh token"],
  ["🔁 Swap", "Refresh token rotation"],
  ["⭐ VIP", "Scope"],
  ["⛔ Ban", "Revocation"],
  ["🎨 Colour change", "Signing key rotation"],
  ["💂 Stage guard", "API checking JWTs"],
  ["🦹 Thief", "Attacker"],
];

function fmtClock(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function fmtSec(ms: number) {
  return `${(ms / 1000).toFixed(1)}s`;
}

function KeyDot({ kid, title }: { kid?: string; title?: string }) {
  if (!kid) return null;
  return (
    <span
      className="dot"
      style={{ background: KEY_HEX[kid] ?? "#999", boxShadow: `0 0 6px ${KEY_HEX[kid] ?? "#999"}` }}
      title={title ?? `${kid} key`}
    />
  );
}

const SKIP_FIELDS = new Set(["t", "kind", "traceId", "actor"]);

function fieldText(e: LogEvent) {
  return Object.entries(e)
    .filter(([k, v]) => !SKIP_FIELDS.has(k) && v !== undefined)
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" ");
}

function hop(e: LogEvent): { who: string; what: string; isMsg: boolean } {
  if (e.kind === "msg" || e.kind === "msg_dropped") {
    const dropped = e.kind === "msg_dropped";
    return {
      who: `${e.from} → ${e.to}`,
      what: dropped ? `${e.type} ❌ dropped (${e.reason})` : String(e.type),
      isMsg: true,
    };
  }
  return { who: e.kind, what: fieldText(e), isMsg: false };
}

export default function Page() {
  const worldRef = useRef<World | null>(null);
  const [seed, setSeed] = useState(42);
  const [seedInput, setSeedInput] = useState("42");
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(10);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [openFan, setOpenFan] = useState<string | null>(null);
  const [traceId, setTraceId] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [adminFan, setAdminFan] = useState("priya");
  const [adminRegion, setAdminRegion] = useState<Region>("US");

  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  playingRef.current = playing;
  speedRef.current = speed;

  const refresh = useCallback(() => {
    if (worldRef.current) setSnap(worldRef.current.snapshot());
  }, []);

  const startWorld = useCallback(
    (s: number) => {
      worldRef.current = createWorld({ seed: s });
      setSeed(s);
      setSeedInput(String(s));
      setTraceId(null);
      setOpenFan(null);
      refresh();
    },
    [refresh],
  );

  // Boot + simulation loop
  useEffect(() => {
    if (!worldRef.current) startWorld(42);
    let raf = 0;
    let last = performance.now();
    let lastRender = 0;
    const loop = (now: number) => {
      const delta = Math.min(now - last, 250);
      last = now;
      const w = worldRef.current;
      if (w && playingRef.current) w.advance(delta * speedRef.current);
      if (now - lastRender >= 100) {
        lastRender = now;
        if (w) setSnap(w.snapshot());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [startWorld]);

  const act = (a: ChaosAction) => {
    worldRef.current?.act(a);
    refresh();
  };

  const downloadLog = () => {
    const w = worldRef.current;
    if (!w) return;
    const blob = new Blob([w.exportJsonl()], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `festpass-seed${seed}.jsonl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const restart = () => {
    const n = Number.parseInt(seedInput, 10);
    startWorld(Number.isFinite(n) ? n : Math.floor(Math.random() * 100000));
  };

  const w = worldRef.current;
  const fans = snap?.fans ?? [];
  const traceEvents = traceId && w ? [...w.trace(traceId)].sort((a, b) => a.t - b.t) : [];
  const recentEvents = logOpen && w ? w.events.slice(-100).reverse() : [];
  const whistles = snap ? [...snap.violations].reverse().slice(0, 20) : [];
  const thief = snap?.thief;

  return (
    <main className="wrap">
      {/* 1. Header */}
      <header className="header card">
        <div className="titleRow">
          <h1>
            FestPass <span aria-hidden>🎪</span>
          </h1>
          <div className="clock" aria-label="virtual time">
            🕒 {fmtClock(snap?.now ?? 0)}
          </div>
        </div>
        <p className="tagline">Login for a 3-region festival. Break it, and watch the referee.</p>
        <div className="controls">
          <button className={`btn ${playing ? "" : "accent"}`} onClick={() => setPlaying((p) => !p)}>
            {playing ? "⏸ Pause" : "▶️ Play"}
          </button>
          <div className="seg" role="group" aria-label="speed">
            {SPEEDS.map((s) => (
              <button key={s} className={`segBtn ${speed === s ? "on" : ""}`} onClick={() => setSpeed(s)}>
                {s}x
              </button>
            ))}
          </div>
        </div>
        <div className="controls">
          <label className="seedLabel">
            Seed
            <input
              className="input seedInput"
              inputMode="numeric"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && restart()}
            />
          </label>
          <button className="btn" onClick={restart}>
            🔄 Restart world
          </button>
        </div>
      </header>

      {/* 2. Referee scoreboard */}
      <section className="card">
        <h2>🧑‍⚖️ Referee</h2>
        <div className="rules">
          {RULE_IDS.map((id) => {
            const n = snap?.counts[id] ?? 0;
            return (
              <div key={`${id}-${n}`} className={`rule ${n > 0 ? "bad pulse" : "good"}`}>
                <div className="ruleHead">
                  <span className="ruleId">{id}</span>
                  <span className="ruleCount">{n > 0 ? `🚨 ${n}` : "✅ 0"}</span>
                </div>
                <div className="ruleText">{RULES[id]}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. World */}
      <section className="card">
        <h2>🌍 The festival</h2>
        {thief && (
          <p className="thiefLine">
            🦹 Thief:{" "}
            {thief.holding
              ? `holding a stolen wristband in ${thief.region}`
              : thief.armedOn
                ? `lurking, waiting for ${thief.armedOn} to swap a voucher`
                : "off duty"}
          </p>
        )}
        <div className="regions">
          {snap?.regions.map((r) => {
            const auth = r.auth as { kid?: string; vouchers?: number; banned?: string[] };
            const gateKeys = ((r.gate as { keys?: string[] }).keys ?? []) as string[];
            const here = fans.filter((f) => f.region === r.name);
            const openHere = here.find((f) => f.id === openFan);
            const nextLag = LAG_STEPS[(LAG_STEPS.indexOf(r.lagMs) + 1) % LAG_STEPS.length] ?? 0;
            const stale = auth.kid && !gateKeys.includes(auth.kid);
            return (
              <div key={r.name} className={`region ${r.cut ? "cut" : ""}`}>
                <div className="regionHead">
                  <h3>
                    {REGION_FLAGS[r.name]} {r.name}
                  </h3>
                  <span className={`status ${r.cut ? "st-cut" : r.lagMs > 0 ? "st-lag" : "st-ok"}`}>
                    {r.cut ? "✂️ cut off" : r.lagMs > 0 ? `🐢 lag +${r.lagMs}ms` : "🟢 online"}
                  </span>
                </div>
                <dl className="facts">
                  <div>
                    <dt>Auth key</dt>
                    <dd>
                      <KeyDot kid={auth.kid} /> {auth.kid}
                    </dd>
                  </div>
                  <div>
                    <dt>Gate knows</dt>
                    <dd>
                      {gateKeys.map((k) => (
                        <KeyDot key={k} kid={k} />
                      ))}
                      {stale && <span className="warn"> stale!</span>}
                    </dd>
                  </div>
                  <div>
                    <dt>Vouchers</dt>
                    <dd>🧾 {auth.vouchers ?? 0}</dd>
                  </div>
                  <div>
                    <dt>Restarts</dt>
                    <dd>♻️ {r.restarts}</dd>
                  </div>
                  <div className="wide">
                    <dt>Banned</dt>
                    <dd>{auth.banned?.length ? `⛔ ${auth.banned.join(", ")}` : "nobody"}</dd>
                  </div>
                </dl>
                <div className="fans">
                  {here.length === 0 && <span className="muted">No fans here right now</span>}
                  {here.map((f) => (
                    <button
                      key={f.id}
                      className={`fan ${openFan === f.id ? "open" : ""}`}
                      onClick={() => setOpenFan(openFan === f.id ? null : f.id)}
                    >
                      <span className="fanEmoji">{f.emoji}</span>
                      <span className="fanName">{f.name}</span>
                      {f.wristband && <KeyDot kid={f.wristband.kid} title={`${f.wristband.kid} wristband`} />}
                      {f.wristband?.vip && <span title="VIP">⭐</span>}
                      {f.wristband && (
                        <span className="mins">⏳{Math.ceil(f.wristband.expiresIn / 60000)}m</span>
                      )}
                      {f.lockouts > 0 && <span title={`locked out ${f.lockouts}x`}>🔒</span>}
                      {f.bannedNotice && <span title="told they are banned">⛔</span>}
                      {f.targeted && <span title="thief is watching">🎯</span>}
                    </button>
                  ))}
                </div>
                {openHere && (
                  <div className="fanStatus">
                    {openHere.emoji} <b>{openHere.name}</b>: {openHere.status}
                    {openHere.lockouts > 0 && ` (locked out ${openHere.lockouts}x)`}
                    {!openHere.hasVoucher && " · no voucher"}
                  </div>
                )}
                <div className="chaos">
                  <button className="btn small" onClick={() => act({ type: "lag", region: r.name, ms: nextLag })}>
                    🐢 Lag {r.lagMs > 0 ? `${r.lagMs}ms` : "off"}
                  </button>
                  <button
                    className={`btn small ${r.cut ? "accent" : ""}`}
                    onClick={() => act({ type: "cut", region: r.name, on: !r.cut })}
                  >
                    {r.cut ? "🔌 Reconnect" : "✂️ Cut off"}
                  </button>
                  <button className="btn small" onClick={() => act({ type: "restart", region: r.name })}>
                    ♻️ Restart
                  </button>
                  <button className="btn small" onClick={() => act({ type: "rotateKey", region: r.name })}>
                    🎨 Rotate colour
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Global controls */}
      <section className="card">
        <h2>🎛️ Mischief desk</h2>
        <label className="toggle">
          <input
            type="checkbox"
            checked={(snap?.wifiDrop ?? 0) > 0}
            onChange={(e) => act({ type: "wifiDrop", p: e.target.checked ? 0.3 : 0 })}
          />
          <span className="slider" aria-hidden />
          <span>📶 Festival Wi-Fi. Bad Wi-Fi: replies get lost</span>
        </label>
        <div className="adminRow">
          <select className="input" value={adminFan} onChange={(e) => setAdminFan(e.target.value)} aria-label="fan">
            {fans.map((f) => (
              <option key={f.id} value={f.id}>
                {f.emoji} {f.name}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={adminRegion}
            onChange={(e) => setAdminRegion(e.target.value as Region)}
            aria-label="region"
          >
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                via {r}
              </option>
            ))}
          </select>
        </div>
        <div className="adminBtns">
          <button className="btn danger" onClick={() => act({ type: "ban", fan: adminFan, region: adminRegion })}>
            ⛔ Ban
          </button>
          <button
            className="btn"
            onClick={() => act({ type: "setVip", fan: adminFan, vip: true, region: adminRegion })}
          >
            ⭐ Make VIP
          </button>
          <button
            className="btn"
            onClick={() => act({ type: "setVip", fan: adminFan, vip: false, region: adminRegion })}
          >
            ✖️ Remove VIP
          </button>
          <button className="btn accent" onClick={() => act({ type: "thief", fan: adminFan })}>
            🦹 Send thief
          </button>
        </div>
        <p className="muted small">The thief strikes the next time that fan swaps a voucher.</p>
      </section>

      {/* 5. Whistles */}
      <section className="card">
        <h2>📣 Whistles</h2>
        {whistles.length === 0 && <p className="muted">No whistles yet. Try some chaos!</p>}
        <ul className="whistles">
          {whistles.map((v, i) => (
            <li key={`${v.t}-${v.rule}-${i}`} className="whistle">
              <span className="chip bad">{v.rule}</span>
              <span className="time">{fmtClock(v.t)}</span>
              <span className="msg">{v.message}</span>
              {v.traceId && (
                <button className="btn small" onClick={() => setTraceId(v.traceId!)}>
                  🔍 trace
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* 7. Event log */}
      <section className="card">
        <div className="logHead">
          <button className="btn" onClick={() => setLogOpen((o) => !o)}>
            {logOpen ? "▾" : "▸"} Event log ({snap?.eventCount ?? 0})
          </button>
          <button className="btn" onClick={downloadLog}>
            ⬇️ Download log (JSONL)
          </button>
        </div>
        {logOpen && (
          <ol className="log">
            {recentEvents.map((e, i) => (
              <li
                key={`${e.t}-${i}`}
                className={e.kind === "violation" ? "logBad" : ""}
                onClick={() => e.traceId && setTraceId(e.traceId)}
              >
                <span className="time">{fmtSec(e.t)}</span> <b>{e.kind}</b>{" "}
                {e.kind === "msg" ? `${e.from} → ${e.to} ${e.type}` : fieldText(e)}
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* 8. Footer */}
      <footer className="card footer">
        <h2>🔐 How it maps to Auth0</h2>
        <table className="map">
          <tbody>
            {AUTH0_MAP.map(([a, b]) => (
              <tr key={a}>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <a className="gh" href="https://github.com/vidhyaranganathan/festpass" target="_blank" rel="noreferrer">
          Source on GitHub ↗
        </a>
      </footer>

      {/* 6. Trace view */}
      {traceId && (
        <div className="modalBack" onClick={() => setTraceId(null)}>
          <div className="modal" role="dialog" aria-label={`trace ${traceId}`} onClick={(e) => e.stopPropagation()}>
            <div className="modalHead">
              <h2>🔍 Trace {traceId}</h2>
              <button className="btn small" onClick={() => setTraceId(null)}>
                ✖ Close
              </button>
            </div>
            {traceEvents.length === 0 && <p className="muted">These events have scrolled out of memory.</p>}
            <ol className="trace">
              {traceEvents.map((e, i) => {
                const h = hop(e);
                return (
                  <li key={i} className={`hop ${h.isMsg ? "isMsg" : "isEvent"} ${e.kind === "violation" ? "logBad" : ""}`}>
                    <span className="time">{fmtSec(e.t)}</span>
                    <span className="who">{h.who}</span>
                    <span className="what">{h.what}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </main>
  );
}
