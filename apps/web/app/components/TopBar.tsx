"use client";

import { useState } from "react";
import { fmtClock } from "../lib/theme";
import type { WorldApi } from "./useWorld";

const SPEEDS = [1, 10, 60];
const BAD_WIFI = 0.3;

export function TopBar({ api, onHelp }: { api: WorldApi; onHelp: () => void }) {
  const [open, setOpen] = useState(false);
  const [seedText, setSeedText] = useState(String(api.seed));
  const bad = (api.snap?.wifiDrop ?? 0) > 0;

  return (
    <header className="topbar">
      <div className="brand">
        FestPass <span className="emoji">🎪</span>
      </div>
      <div className="clock num" aria-label="Festival clock">
        {fmtClock(api.snap?.now ?? 0)}
      </div>
      <div className="tbControls">
        <button
          className="iconBtn"
          onClick={() => api.setPlaying(!api.playing)}
          aria-label={api.playing ? "Pause" : "Play"}
          title={api.playing ? "Pause" : "Play"}
        >
          {api.playing ? "❚❚" : "▶"}
        </button>
        <div className="seg" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} className={api.speed === s ? "on" : ""} onClick={() => api.setSpeed(s)}>
              {s}x
            </button>
          ))}
        </div>
        <button
          className={`iconBtn wifi${bad ? " bad" : ""}`}
          onClick={() => api.act({ type: "wifiDrop", p: bad ? 0 : BAD_WIFI })}
          aria-label={bad ? "Wi-Fi is bad. Make it good" : "Wi-Fi is good. Make it bad"}
          title={bad ? "Wi-Fi: bad" : "Wi-Fi: good"}
        >
          <span className="emoji">{bad ? "📵" : "📶"}</span>
        </button>
        <button className="iconBtn help" onClick={onHelp} aria-label="How to read the map" title="How to read the map">
          ?
        </button>
        <div className="gearWrap">
          <button className={`iconBtn${open ? " on" : ""}`} onClick={() => setOpen(!open)} aria-label="Settings">
            ⚙
          </button>
          {open && (
            <form
              className="popover"
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number.parseInt(seedText, 10);
                api.restart(Number.isFinite(n) ? n : 42);
                setOpen(false);
              }}
            >
              <label>
                <span>Seed</span>
                <input inputMode="numeric" value={seedText} onChange={(e) => setSeedText(e.target.value)} />
              </label>
              <button className="btn primary" type="submit">
                Restart festival
              </button>
              <p className="fine">Same seed, same festival, every time.</p>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
