"use client";

import type { Region } from "@festpass/world";
import { REJECT_REASON, humanStatus } from "../lib/describe";
import { REGION_FLAG, fmtClock, keyHex } from "../lib/theme";
import type { Selection } from "./FestivalMap";
import { TraceView } from "./TraceView";
import type { WorldApi } from "./useWorld";
import { venueInfo } from "./venueInfo";

const LAG_STEPS = [0, 500, 2000];

export function Panel({
  api,
  selection,
  onClose,
}: {
  api: WorldApi;
  selection: Selection;
  onClose: () => void;
}) {
  if (!selection) {
    return (
      <section className="panel idle" aria-label="How to use">
        <p className="hint">
          <span className="hintIcon">👆</span>
          <span>
            <strong>Tap a fan</strong> to see where they are going and why, or <strong>tap a venue</strong> to cause some trouble.
            Every dot on the map is a real message.
          </span>
        </p>
      </section>
    );
  }

  return (
    <section className="panel sheet" aria-label="Details">
      <div className="sheetGrip" aria-hidden />
      <button className="iconBtn close" onClick={onClose} aria-label="Close">
        ✕
      </button>
      {selection.kind === "fan" && <FanPanel api={api} id={selection.id} />}
      {selection.kind === "venue" && <VenuePanel api={api} region={selection.region} />}
      {selection.kind === "trace" && (
        <TraceView world={api.world} traceId={selection.traceId} title={selection.title} icon={selection.icon} />
      )}
    </section>
  );
}

function FanPanel({ api, id }: { api: WorldApi; id: string }) {
  const f = api.snap?.fans.find((x) => x.id === id);
  if (!f) return <p className="muted">This fan has left the festival.</p>;
  const w = f.wristband;
  const now = api.snap?.now ?? 0;
  const plan = f.plan;
  const stage = (s: string) => (s === "vip" ? "VIP stage" : "main stage");
  const planLine = plan && !(f.onStage && plan.startsIn === 0 && plan.region === f.region && plan.stage === f.onStage)
    ? plan.startsIn > 0
      ? `Going to see ${plan.artist} on the ${plan.region} ${stage(plan.stage)}, starts in ${fmtClock(plan.startsIn).replace(/^0/, "")}`
      : `Going to see ${plan.artist} on the ${plan.region} ${stage(plan.stage)}, playing now`
    : undefined;
  return (
    <>
      <header className="panelHead">
        <span className={`bigAvatar${f.isPlayer ? " you" : ""}`} style={{ borderColor: keyHex(w?.kid) }}>
          {f.emoji}
        </span>
        <div>
          <h2>
            {f.name}
            {f.isPlayer && <span className="pill accent">You</span>}
          </h2>
          <p className="sub">
            {f.travel ? (
              <>
                🚶 {f.travel.from} → {f.travel.to}
                <span className="miniTrack">
                  <span style={{ width: `${Math.round(f.travel.progress * 100)}%` }} />
                </span>
              </>
            ) : (
              <>
                {REGION_FLAG[f.region]} In {f.region}
                {f.onStage ? ` · on the ${stage(f.onStage)}` : " · in the crowd"}
              </>
            )}
            {f.pending ? " · ⏳ waiting for a reply" : ""}
          </p>
        </div>
      </header>
      <p className="status">{humanStatus(f.status)}</p>
      {planLine && <p className="plan">📍 {planLine}</p>}
      {f.favourites.length > 0 && (
        <div className="favs">
          <span className="favsLabel">Favourites</span>
          {f.favourites.map((a) => (
            <span key={a} className={`pill${plan?.artist === a ? " fav" : ""}`}>
              {plan?.artist === a ? "♪ " : ""}
              {a}
            </span>
          ))}
        </div>
      )}
      <dl className="facts">
        <div>
          <dt>Wristband</dt>
          <dd>
            {w ? (
              <>
                <span className="swatch" style={{ background: keyHex(w.kid) }} />
                {w.kid}
                {w.vip ? " · ⭐ VIP" : ""}
              </>
            ) : (
              <span className="muted">None</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Time left</dt>
          <dd className="num">{w ? fmtClock(w.expiresIn) : "–"}</dd>
        </div>
        <div>
          <dt>Voucher</dt>
          <dd>{f.hasVoucher ? "🎟️ Yes" : <span className="muted">No</span>}</dd>
        </div>
        <div>
          <dt>Locked out</dt>
          <dd className="num">
            {f.lockouts} {f.lockouts === 1 ? "time" : "times"}
          </dd>
        </div>
        {f.lastRejected && (
          <div className="wide">
            <dt>Last turned away</dt>
            <dd>
              ✗ {REJECT_REASON[f.lastRejected.reason] ?? f.lastRejected.reason}
              <span className="muted num">
                at {fmtClock(f.lastRejected.t)} ({fmtClock(Math.max(0, now - f.lastRejected.t)).replace(/^0/, "")} ago)
              </span>
            </dd>
          </div>
        )}
        {(f.bannedNotice || f.targeted) && (
          <div className="wide">
            <dt>Watch out</dt>
            <dd>
              {f.bannedNotice && <span className="pill bad">⛔ Told they are banned</span>}
              {f.targeted && <span className="pill warn">🎯 A thief is following</span>}
            </dd>
          </div>
        )}
      </dl>
      <h3 className="actionsTitle">Organizer actions</h3>
      <div className="actions">
        <button className="btn danger" onClick={() => api.act({ type: "ban", fan: f.id, region: f.region })}>
          🚫 Ban
        </button>
        <button className="btn" onClick={() => api.act({ type: "setVip", fan: f.id, vip: !w?.vip, region: f.region })}>
          ⭐ {w?.vip ? "Remove VIP" : "Give VIP"}
        </button>
        <button className="btn" disabled={f.targeted} onClick={() => api.act({ type: "thief", fan: f.id })}>
          🦹 {f.targeted ? "Thief sent" : "Send thief"}
        </button>
      </div>
      <p className="fine">
        Ban and VIP go to the {f.region} booth, then sync to the other venues. The thief strikes at their next voucher swap.
      </p>
    </>
  );
}

function VenuePanel({ api, region }: { api: WorldApi; region: Region }) {
  const v = venueInfo(api.snap, region);
  if (!v) return null;
  const stale = !v.keys.includes(v.kid);
  const nextLag = LAG_STEPS[(LAG_STEPS.indexOf(v.lagMs) + 1) % LAG_STEPS.length] ?? 0;
  const names = v.banned.map((id) => api.snap?.fans.find((f) => f.id === id)?.name ?? id);
  return (
    <>
      <header className="panelHead">
        <span className="bigAvatar venueAvatar">{REGION_FLAG[region]}</span>
        <div>
          <h2>{region} venue</h2>
          <p className="sub">
            {v.cut ? <span className="pill bad">✂️ Cut off</span> : <span className="pill good">Connected</span>}
            {v.lagMs > 0 && <span className="pill warn">🐢 +{v.lagMs} ms</span>}
            {v.restarts > 0 && <span className="pill">🔄 Restarted {v.restarts}×</span>}
          </p>
        </div>
      </header>
      <dl className="facts">
        <div>
          <dt>Booth colour</dt>
          <dd>
            <span className="swatch" style={{ background: keyHex(v.kid) }} />
            {v.kid}
          </dd>
        </div>
        <div>
          <dt>Gate accepts</dt>
          <dd>
            {v.keys.map((k) => (
              <span key={k} className="keyChip">
                <span className="swatch" style={{ background: keyHex(k) }} />
                {k}
              </span>
            ))}
            {stale && <span className="pill warn">behind the booth</span>}
          </dd>
        </div>
        <div>
          <dt>Vouchers known</dt>
          <dd className="num">
            {v.vouchers} <span className="muted">({v.used} used)</span>
          </dd>
        </div>
        <div>
          <dt>Sync</dt>
          <dd className="num">
            ↑ {v.sent} out · ↓ {v.received} in
          </dd>
        </div>
        <div className="wide">
          <dt>Banned here</dt>
          <dd>{names.length ? names.join(", ") : <span className="muted">Nobody</span>}</dd>
        </div>
      </dl>
      <h3 className="actionsTitle">Chaos</h3>
      <div className="actions grid2">
        <button
          className={`btn${v.lagMs ? " warnOn" : ""}`}
          title={`Next: ${nextLag ? `${nextLag} ms` : "off"}`}
          onClick={() => api.act({ type: "lag", region, ms: nextLag })}
        >
          🐢 Lag: {v.lagMs ? `${v.lagMs} ms` : "off"}
        </button>
        <button className={`btn${v.cut ? " on" : " danger"}`} onClick={() => api.act({ type: "cut", region, on: !v.cut })}>
          {v.cut ? "🔌 Reconnect" : "✂️ Cut off"}
        </button>
        <button className="btn" onClick={() => api.act({ type: "restart", region })}>
          🔄 Restart
        </button>
        <button className="btn" onClick={() => api.act({ type: "rotateKey", region })}>
          🎨 Change colour
        </button>
      </div>
      <p className="fine">Lag cycles off, 500 ms, 2000 ms. A restart wipes the venue&apos;s memory. A new colour reaches other gates only through sync.</p>
    </>
  );
}
