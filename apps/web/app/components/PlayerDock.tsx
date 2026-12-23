"use client";

import { useState } from "react";
import { REGIONS, type Region } from "@festpass/world";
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
            {me.name} · {REGION_FLAG[me.region]} {me.region}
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
      <div className="dockActions">
        <button className="btn act" disabled={busy} onClick={() => api.playerAct({ type: "login" })}>
          <span className="emoji">🔑</span>Log in
        </button>
        <button className="btn act" disabled={busy || !me.hasVoucher} onClick={() => api.playerAct({ type: "swap" })}>
          <span className="emoji">🔁</span>Swap voucher
        </button>
        <button className="btn act enter" disabled={busy} onClick={() => api.playerAct({ type: "enter", stage: "main" })}>
          <span className="emoji">🎶</span>Enter Main
        </button>
        <button className="btn act vip" disabled={busy} onClick={() => api.playerAct({ type: "enter", stage: "vip" })}>
          <span className="emoji">⭐</span>Enter VIP
        </button>
      </div>
      <div className="dockGo">
        <span className="goLabel">Go to</span>
        <div className="seg wideSeg">
          {REGIONS.map((r) => (
            <button key={r} className={me.region === r ? "on" : ""} onClick={() => api.playerAct({ type: "move", region: r })}>
              {REGION_FLAG[r]} {r}
            </button>
          ))}
        </div>
      </div>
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
