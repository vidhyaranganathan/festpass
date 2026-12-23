"use client";

import { useState } from "react";
import { REGIONS, TRAVEL_MS, type Region } from "@festpass/world";
import { humanStatus } from "../lib/describe";
import { REGION_FLAG, fmtClock, keyHex } from "../lib/theme";
import type { WorldApi } from "./useWorld";

const EMOJIS = ["🦄", "🐸", "🤖", "👽", "🦊", "🐼", "🧚", "🐙"];

export function PlayerDock({ api, onInspect }: { api: WorldApi; onInspect: (id: string) => void }) {
  const [joining, setJoining] = useState(false);
  const me = api.playerId ? api.snap?.fans.find((f) => f.id === api.playerId) : undefined;

  if (!me) {
    return (
      <>
        <div className="dock cta">
          <button className="btn primary big" onClick={() => setJoining(true)}>
            🎟️ Join the festival
          </button>
          <p className="fine dockFine">Be a fan yourself: log in, swap vouchers, walk between venues.</p>
        </div>
        {joining && <JoinDialog onCancel={() => setJoining(false)} onJoin={(n, e, r) => (api.join(n, e, r), setJoining(false))} />}
      </>
    );
  }

  const w = me.wristband;
  const busy = !!me.pending;
  const walking = !!me.travel;
  const recentErr = api.playerMsg && api.vclock - api.playerMsg.at < 4000 ? api.playerMsg.text : null;
  const line = recentErr ?? (busy ? "Waiting for a reply…" : humanStatus(me.status));

  return (
    <div className="dock">
      <button className="dockMe" onClick={() => onInspect(me.id)} aria-label="Show my details">
        <span className="bigAvatar you small" style={{ borderColor: keyHex(w?.kid) }}>
          {me.emoji}
        </span>
        <span className="dockMeText">
          <strong>
            {me.name} · {me.travel ? `🚶 ${me.travel.from} → ${me.travel.to}` : `${REGION_FLAG[me.region]} ${me.region}`}
          </strong>
          <span className={`dockLine${recentErr ? " err" : ""}`}>{line}</span>
        </span>
        <span className="dockBand">
          {w ? (
            <>
              <span className="swatch" style={{ background: keyHex(w.kid) }} />
              <span className="num">{fmtClock(w.expiresIn)}</span>
              {w.vip && <span className="emoji">⭐</span>}
            </>
          ) : (
            <span className="muted">No band</span>
          )}
          <span className={me.hasVoucher ? "" : "dim"} title={me.hasVoucher ? "Has a voucher" : "No voucher"}>
            🎟️
          </span>
        </span>
      </button>
      {!me.travel && <LocalLineup api={api} region={me.region} />}
      <div className="dockActions">
        <button className="btn act" disabled={busy || walking} onClick={() => api.playerAct({ type: "login" })}>
          <span className="emoji">🔑</span>Log in
        </button>
        <button className="btn act" disabled={busy || walking || !me.hasVoucher} onClick={() => api.playerAct({ type: "swap" })}>
          <span className="emoji">🔁</span>Swap voucher
        </button>
        <button className="btn act enter" disabled={busy || walking} onClick={() => api.playerAct({ type: "enter", stage: "main" })}>
          <span className="emoji">🎶</span>Enter Main
        </button>
        <button className="btn act vip" disabled={busy || walking} onClick={() => api.playerAct({ type: "enter", stage: "vip" })}>
          <span className="emoji">⭐</span>Enter VIP
        </button>
      </div>
      <div className="dockGo">
        <span className="goLabel">Walk to</span>
        <div className="seg wideSeg goSeg">
          {REGIONS.map((r) => {
            const here = !me.travel && me.region === r;
            const going = me.travel?.to === r;
            const secs = Math.round((TRAVEL_MS[`${me.region}-${r}`] ?? 0) / 1000);
            return (
              <button
                key={r}
                className={here || going ? "on" : ""}
                disabled={walking || here}
                onClick={() => api.playerAct({ type: "move", region: r })}
              >
                <span>
                  {REGION_FLAG[r]} {r}
                </span>
                <small>{here ? "You're here" : going ? `${Math.round(me.travel!.progress * 100)}%` : `about ${secs}s`}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LocalLineup({ api, region }: { api: WorldApi; region: Region }) {
  const now = api.snap?.now ?? 0;
  const sets = api.snap?.lineup.filter((l) => l.now.region === region) ?? [];
  const main = sets.find((l) => l.now.stage === "main");
  const vip = sets.find((l) => l.now.stage === "vip");
  if (!main || !vip) return null;
  return (
    <div className="dockLineup">
      <span>
        <b>Main</b> {main.now.artist}
      </span>
      <span className="gold">
        <b>VIP</b> {vip.now.artist}
      </span>
      <span className="muted num">ends in {fmtClock(Math.max(0, main.now.endsAt - now)).replace(/^0/, "")}</span>
    </div>
  );
}

function JoinDialog({ onCancel, onJoin }: { onCancel: () => void; onJoin: (name: string, emoji: string, region: Region) => void }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [region, setRegion] = useState<Region>("EU");
  return (
    <div className="scrim" onClick={onCancel}>
      <form
        className="dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onJoin(name.trim() || "Guest", emoji, region);
        }}
      >
        <h2>Join the festival</h2>
        <p className="sub">You become a fan on the map. Start at a booth to get your wristband.</p>
        <label className="field">
          <span>Your name</span>
          <input autoFocus maxLength={16} placeholder="Guest" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>Pick a look</span>
          <div className="emojiPick">
            {EMOJIS.map((e) => (
              <button type="button" key={e} className={e === emoji ? "on" : ""} onClick={() => setEmoji(e)} aria-label={`Avatar ${e}`}>
                {e}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Start in</span>
          <div className="seg wideSeg">
            {REGIONS.map((r) => (
              <button type="button" key={r} className={region === r ? "on" : ""} onClick={() => setRegion(r)}>
                {REGION_FLAG[r]} {r}
              </button>
            ))}
          </div>
        </div>
        <div className="dialogActions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Join
          </button>
        </div>
      </form>
    </div>
  );
}
