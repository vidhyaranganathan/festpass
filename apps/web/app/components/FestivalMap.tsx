"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { REGIONS, SET_MS, TRAVEL_MS, type Region, type Snapshot } from "@festpass/world";
import {
  BOOTH_PT,
  GATE_PT,
  PHONE,
  STAND,
  VENUE_H,
  VENUE_W,
  WIDE,
  ZONE,
  bendCtrl,
  gridSlots,
  linkFor,
  quad,
  towerPt,
  venuePt,
  type MapLayout,
  type Pt,
} from "../lib/geometry";
import { DotEngine } from "../lib/dots";
import { DOT_HEX, REGION_FLAG, fmtClock, keyHex } from "../lib/theme";
import type { WorldApi } from "./useWorld";
import { venueInfo } from "./venueInfo";

export type Selection =
  | { kind: "fan"; id: string }
  | { kind: "venue"; region: Region }
  | { kind: "trace"; traceId: string; title: string; icon: string }
  | null;

const SVGNS = "http://www.w3.org/2000/svg";

export function useIsWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 960px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

interface Target {
  /** Standing in a slot, or walking along a link. */
  slot?: Pt;
  walk?: { from: Region; to: Region; progress: number; at: number };
  region: Region;
  label: string;
}

const short = (name: string) => (name.length > 7 ? `${name.slice(0, 6)}.` : name);

export function FestivalMap({
  api,
  selection,
  onSelect,
}: {
  api: WorldApi;
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const wide = useIsWide();
  const L = wide ? WIDE : PHONE;
  const { snap } = api;

  // ---- where everyone stands (engine truth) ----
  const thiefVisible = snap ? snap.thief.holding || api.vclock - api.thiefSeenAt < 12_000 : false;
  const targets = useMemo(() => {
    const out = new Map<string, Target>();
    if (!snap) return out;
    const zones = new Map<string, { id: string; name: string }[]>();
    const put = (key: string, id: string, name: string) => {
      const list = zones.get(key) ?? [];
      list.push({ id, name });
      zones.set(key, list);
    };
    for (const f of snap.fans) {
      if (f.travel) {
        out.set(f.id, {
          walk: { ...f.travel, at: snap.now },
          region: f.travel.from,
          label: f.isPlayer ? "You" : short(f.name),
        });
        continue;
      }
      put(`${f.region}:${f.onStage ?? "crowd"}`, f.id, f.isPlayer ? "You" : f.name);
    }
    if (thiefVisible) {
      const o = api.thiefOutcome;
      const slot = Math.floor(snap.now / SET_MS);
      const zone = o && o.ok && o.region === snap.thief.region && o.slot === slot ? o.stage : "crowd";
      put(`${snap.thief.region}:${zone}`, "thief", "Thief");
    }
    for (const [key, list] of zones) {
      const [region, zone] = key.split(":") as [Region, "main" | "vip" | "crowd"];
      const r = STAND[zone];
      const v = L.venue[region];
      const { slots, tight } = gridSlots({ x: v.x + r.x, y: v.y + r.y, w: r.w, h: r.h }, list.length);
      list.forEach((it, i) =>
        out.set(it.id, { slot: slots[i], region, label: tight ? it.name.charAt(0) : short(it.name) }),
      );
    }
    return out;
  }, [snap, api.thiefOutcome, thiefVisible, L]);

  // ---- positions and dots, drawn outside React at 60fps ----
  const fanEls = useRef(new Map<string, SVGGElement>());
  const pos = useRef(new Map<string, Pt>());
  const dotsRef = useRef<SVGGElement>(null);
  const puffsRef = useRef<SVGGElement>(null);
  const engine = useRef(new DotEngine());
  const geo = useRef({ L, targets, snap, world: api.world });
  geo.current = { L, targets, snap, world: api.world };

  useEffect(() => {
    engine.current.clear();
    pos.current.clear();
  }, [api.gen, L]);

  const targetPt = (t: Target, now: number, Lx: MapLayout): Pt => {
    if (t.slot) return t.slot;
    const w = t.walk!;
    const dur = TRAVEL_MS[`${w.from}-${w.to}`] ?? 60_000;
    const p = Math.min(1, Math.max(0, w.progress + (now - w.at) / dur));
    const link = linkFor(Lx, w.from, w.to);
    const a = towerPt(Lx, w.from);
    const b = towerPt(Lx, w.to);
    return quad(a, link?.c ?? bendCtrl(a, b), b, p);
  };

  const fanRef = (id: string) => (el: SVGGElement | null) => {
    if (!el) {
      fanEls.current.delete(id);
      return;
    }
    fanEls.current.set(id, el);
    const { targets, snap, L } = geo.current;
    const t = targets.get(id);
    if (t && !pos.current.has(id)) {
      const p = targetPt(t, snap?.now ?? 0, L);
      pos.current.set(id, p);
      el.setAttribute("transform", `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
    }
  };

  useEffect(() => {
    let last = performance.now();
    const resolver = {
      at(addr: string) {
        const { L, targets, snap } = geo.current;
        if (addr === "admin") return { p: L.hq, region: "US" as Region };
        if (addr.startsWith("fan/") || addr === "thief") {
          const id = addr === "thief" ? "thief" : addr.slice(4);
          const p = pos.current.get(id);
          const t = targets.get(id);
          const region = t?.region ?? (addr === "thief" ? snap?.thief.region : snap?.fans.find((f) => f.id === id)?.region);
          if (!region) return undefined;
          if (p) return { p, region };
          const c = STAND.crowd;
          return { p: venuePt(L, region, { x: c.x + c.w / 2, y: c.y + c.h / 2 }), region };
        }
        const [region, svc] = addr.split("/") as [Region, string];
        if (!L.venue[region]) return undefined;
        if (svc === "auth") return { p: venuePt(L, region, BOOTH_PT), region };
        if (svc === "gate") return { p: venuePt(L, region, GATE_PT), region };
        return { p: towerPt(L, region), region };
      },
      link(a: Region, b: Region) {
        return linkFor(geo.current.L, a, b)?.c;
      },
    };
    const offEv = api.onEvent((e, v, speed) => engine.current.add(e, v, speed, resolver));
    const offFrame = api.onFrame((v) => {
      const t0 = performance.now();
      const dt = Math.max(0, Math.min(64, t0 - last));
      last = t0;
      const { targets, world, L } = geo.current;
      const now = world?.clock.now ?? 0;
      for (const [id, el] of fanEls.current) {
        const t = targets.get(id);
        if (!t) continue;
        const tp = targetPt(t, now, L);
        const cur = pos.current.get(id) ?? tp;
        const k = 1 - Math.exp(-dt / (t.walk ? 70 : 150));
        const dx = tp.x - cur.x;
        const dy = tp.y - cur.y;
        const next = Math.abs(dx) + Math.abs(dy) < 0.05 ? tp : { x: cur.x + dx * k, y: cur.y + dy * k };
        pos.current.set(id, next);
        el.setAttribute("transform", `translate(${next.x.toFixed(2)},${next.y.toFixed(2)})`);
      }
      const { dots, puffs } = engine.current.frame(v);
      paintDots(dotsRef.current, dots);
      paintPuffs(puffsRef.current, puffs);
    });
    return () => {
      offEv();
      offFrame();
    };
  }, [api.onEvent, api.onFrame]);

  const selFan = selection?.kind === "fan" ? selection.id : undefined;
  const selVenue = selection?.kind === "venue" ? selection.region : undefined;

  return (
    <div className="mapCard">
      <div className="mapStage">
        <svg
          className="map"
          viewBox={`0 0 ${L.w} ${L.h}`}
          role="img"
          aria-label="Festival map with three venues"
        >
          <Defs />
          <rect className="mapBg" x={0} y={0} width={L.w} height={L.h} onClick={() => onSelect(null)} />
          <Links L={L} snap={snap} />
          <Hq p={L.hq} />
          {REGIONS.map((r) => (
            <Venue
              key={r}
              L={L}
              region={r}
              snap={snap}
              selected={selVenue === r}
              onSelect={() => onSelect({ kind: "venue", region: r })}
            />
          ))}
          <g className="fans">
            {snap?.fans.map((f) => {
              const t = targets.get(f.id);
              if (!t) return null;
              const turnedAway = !!f.lastRejected && (snap.now - f.lastRejected.t) / api.speed < 1500;
              const dest = f.travel
                ? `→ ${f.travel.to}${f.plan && f.plan.region === f.travel.to ? ` · ${f.plan.artist}` : ""}`
                : undefined;
              return (
                <Fan
                  key={f.id}
                  gref={fanRef(f.id)}
                  emoji={f.emoji}
                  name={f.name}
                  label={t.label}
                  ring={f.wristband?.kid}
                  vip={!!f.wristband?.vip}
                  banned={f.bannedNotice}
                  targeted={f.targeted}
                  pending={!!f.pending}
                  player={f.isPlayer}
                  onStage={!!f.onStage && !f.travel}
                  dest={dest}
                  turnedAway={turnedAway}
                  selected={selFan === f.id}
                  onClick={() => onSelect({ kind: "fan", id: f.id })}
                />
              );
            })}
            {thiefVisible && targets.get("thief") && (
              <Fan key="thief" gref={fanRef("thief")} emoji="🦹" name="The thief" label="Thief" thief onStage={false} />
            )}
          </g>
          <g ref={dotsRef} className="dots" />
          <g ref={puffsRef} className="puffs" />
        </svg>
        {snap && snap.wifiDrop > 0 && (
          <div className="mapChip bad">📵 Bad Wi-Fi: replies to fans can get lost</div>
        )}
      </div>
    </div>
  );
}

// ---------- pieces ----------

const Defs = memo(function Defs() {
  return (
    <defs>
      <linearGradient id="venueFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1d1646" />
        <stop offset="1" stopColor="#120d30" />
      </linearGradient>
      <radialGradient id="mainLight" cx="0.5" cy="0" r="1">
        <stop offset="0" stopColor="#22d3ee" stopOpacity="0.32" />
        <stop offset="0.7" stopColor="#22d3ee" stopOpacity="0.04" />
        <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="vipLight" cx="0.5" cy="0" r="1">
        <stop offset="0" stopColor="#ffcc33" stopOpacity="0.34" />
        <stop offset="0.7" stopColor="#ffcc33" stopOpacity="0.05" />
        <stop offset="1" stopColor="#ffcc33" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="skyGlow" cx="0.5" cy="0.45" r="0.6">
        <stop offset="0" stopColor="#3b1f7a" stopOpacity="0.45" />
        <stop offset="1" stopColor="#3b1f7a" stopOpacity="0" />
      </radialGradient>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="3" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
});

function Links({ L, snap }: { L: MapLayout; snap: Snapshot | null }) {
  const reg = (r: Region) => snap?.regions.find((x) => x.name === r);
  return (
    <g className="links">
      <rect x={0} y={0} width={L.w} height={L.h} fill="url(#skyGlow)" pointerEvents="none" />
      {L.links.map((l) => {
        const a = towerPt(L, l.a);
        const b = towerPt(L, l.b);
        const d = `M${a.x},${a.y} Q${l.c.x},${l.c.y} ${b.x},${b.y}`;
        const ra = reg(l.a);
        const rb = reg(l.b);
        const cut = !!(ra?.cut || rb?.cut);
        const lag = (ra?.lagMs ?? 0) + (rb?.lagMs ?? 0);
        const state = cut ? "cut" : lag > 0 ? "lag" : "ok";
        const mid = quad(a, l.c, b, 0.5);
        return (
          <g key={`${l.a}-${l.b}`} className={`link ${state}`}>
            <path d={d} className="linkBase" />
            {!cut && <path d={d} className="linkFlow" style={{ animationDuration: lag > 0 ? `${2.4 + lag / 600}s` : "1.6s" }} />}
            {state !== "ok" && (
              <g transform={`translate(${mid.x},${mid.y})`} className="linkBadge">
                <circle r={10} />
                <text className="emoji" textAnchor="middle" dy={4} fontSize={11}>
                  {cut ? "✂️" : "🐢"}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

function Hq({ p }: { p: Pt }) {
  return (
    <g className="hq" transform={`translate(${p.x},${p.y})`}>
      <circle r={11} />
      <text className="emoji" textAnchor="middle" dy={4} fontSize={11}>
        📣
      </text>
      <text className="hqLabel" textAnchor="middle" y={22}>
        ORGANIZER
      </text>
    </g>
  );
}

function fitFont(text: string, width: number, max: number, min = 6.5) {
  return Math.max(min, Math.min(max, width / (text.length * 0.56)));
}

function StageLineup({
  zone,
  set,
  next,
  now,
  gold,
  title,
}: {
  zone: { x: number; y: number; w: number; h: number };
  set?: { artist: string; startsAt: number; endsAt: number };
  next?: { artist: string };
  now: number;
  gold?: boolean;
  title: string;
}) {
  const inner = zone.w - 14;
  const prog = set ? Math.min(1, Math.max(0, (now - set.startsAt) / (set.endsAt - set.startsAt))) : 0;
  const full = next ? `Next: ${next.artist}` : "";
  const nextText = next && full.length * 0.56 * 6 > inner ? next.artist : full;
  return (
    <g className={`lineup${gold ? " gold" : ""}`}>
      <text className={`zoneLabel${gold ? " gold" : ""}`} x={zone.x + 7} y={zone.y + 11}>
        {title}
      </text>
      {set && (
        <>
          <text className="nowArtist" x={zone.x + 7} y={zone.y + 23} fontSize={fitFont(set.artist, inner, 9.5)}>
            {set.artist}
          </text>
          <rect className="setTrack" x={zone.x + 7} y={zone.y + 27} width={inner} height={2} rx={1} />
          <rect className="setBar" x={zone.x + 7} y={zone.y + 27} width={Math.max(1, inner * prog)} height={2} rx={1} />
        </>
      )}
      {next && (
        <text className="nextArtist" x={zone.x + 7} y={zone.y + zone.h - 5} fontSize={fitFont(nextText, inner, 7.5, 5.5)}>
          {nextText}
        </text>
      )}
    </g>
  );
}

function Venue({
  L,
  region,
  snap,
  selected,
  onSelect,
}: {
  L: MapLayout;
  region: Region;
  snap: Snapshot | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const v = L.venue[region];
  const info = venueInfo(snap, region);
  const tw = L.tower[region];
  const stale = info ? !info.keys.includes(info.kid) : false;
  const boothHex = keyHex(info?.kid);
  const main = snap?.lineup.find((l) => l.now.region === region && l.now.stage === "main");
  const vip = snap?.lineup.find((l) => l.now.region === region && l.now.stage === "vip");
  const now = snap?.now ?? 0;
  const left = main ? Math.max(0, main.now.endsAt - now) : 0;
  const chips: string[] = [];
  if (info?.lagMs) chips.push(`🐢 ${info.lagMs >= 1000 ? `${info.lagMs / 1000}s` : `${info.lagMs}ms`}`);
  if (info?.cut) chips.push("✂️ cut off");

  return (
    <g
      className={`venue${info?.cut ? " isCut" : ""}${selected ? " isSel" : ""}`}
      transform={`translate(${v.x},${v.y})`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      role="button"
      aria-label={`${region} venue`}
    >
      <rect className="venueBox" width={VENUE_W} height={VENUE_H} rx={16} />
      {info && info.restarts > 0 && (
        <rect key={`flash-${info.restarts}`} className="restartFlash" width={VENUE_W} height={VENUE_H} rx={16} />
      )}

      {/* header */}
      <text className="venueName" x={12} y={21}>
        <tspan className="emoji">{REGION_FLAG[region]}</tspan>
        <tspan dx={5}>{region}</tspan>
      </text>
      {chips.length > 0 ? (
        <text className={`venueChips${info?.cut ? " bad" : ""}`} x={VENUE_W - 10} y={20} textAnchor="end">
          {chips.join("  ")}
        </text>
      ) : (
        main && (
          <text className="setClock" x={VENUE_W - 10} y={20} textAnchor="end">
            set ends in {fmtClock(left).replace(/^0/, "")}
          </text>
        )
      )}

      {/* stages */}
      <rect className="stage main" x={ZONE.main.x} y={ZONE.main.y} width={ZONE.main.w} height={ZONE.main.h} rx={10} />
      <rect x={ZONE.main.x} y={ZONE.main.y} width={ZONE.main.w} height={ZONE.main.h} rx={10} fill="url(#mainLight)" />
      <StageLineup zone={ZONE.main} set={main?.now} next={main?.next} now={now} title="MAIN STAGE" />
      <rect className="stage vip" x={ZONE.vip.x} y={ZONE.vip.y} width={ZONE.vip.w} height={ZONE.vip.h} rx={10} />
      <rect x={ZONE.vip.x} y={ZONE.vip.y} width={ZONE.vip.w} height={ZONE.vip.h} rx={10} fill="url(#vipLight)" />
      <StageLineup zone={ZONE.vip} set={vip?.now} next={vip?.next} now={now} gold title="VIP ⭐" />

      {/* gate */}
      <line className="fence" x1={ZONE.gate.x} x2={ZONE.gate.x + ZONE.gate.w} y1={GATE_PT.y} y2={GATE_PT.y} />
      <GateGlyph x={GATE_PT.x} y={GATE_PT.y} keys={info?.keys ?? []} stale={stale} />

      {/* crowd */}
      <rect className="crowd" x={ZONE.crowd.x} y={ZONE.crowd.y} width={ZONE.crowd.w} height={ZONE.crowd.h} rx={10} />
      <text className="zoneLabel" x={ZONE.crowd.x + 8} y={ZONE.crowd.y + 11}>
        CROWD
      </text>

      {/* booth */}
      <BoothGlyph x={ZONE.booth.x} y={ZONE.booth.y} w={ZONE.booth.w} h={ZONE.booth.h} kid={info?.kid} pulse={!!info?.kid && info.kid !== "red"} />

      {/* sync tower */}
      <g className="tower" transform={`translate(${tw.x},${tw.y})`}>
        <circle r={7} />
        <circle r={2.4} className="towerCore" />
      </g>
    </g>
  );
}

/** The gate pill: label plus the key colours it accepts. Shared with the legend. */
export function GateGlyph({ x, y, keys, stale }: { x: number; y: number; keys: string[]; stale?: boolean }) {
  return (
    <g transform={`translate(${x},${y})`} className={`gate${stale ? " stale" : ""}`}>
      <rect x={-40} y={-10} width={80} height={20} rx={10} />
      <text className="gateLabel" x={-31} y={3.5}>
        GATE
      </text>
      {keys.slice(0, 3).map((k, i) => (
        <circle key={k + i} cx={14 + i * 9} cy={0} r={4} fill={keyHex(k)} className="keyDot" />
      ))}
      {stale && (
        <text className="staleMark" x={44} y={4}>
          !
        </text>
      )}
    </g>
  );
}

/** The booth kiosk, its awning and key swatch in the current wristband colour. Shared with the legend. */
export function BoothGlyph({ x, y, w, h, kid, pulse }: { x: number; y: number; w: number; h: number; kid?: string; pulse?: boolean }) {
  const hex = keyHex(kid);
  const cx = x + w / 2;
  const cy = h > 60 ? y + h / 2 + 6 : y + h / 2 + 4;
  return (
    <g className="booth">
      <rect className="boothBody" x={x} y={y} width={w} height={h} rx={10} />
      <path className="awning" d={`M${x} ${y + 10} a10 10 0 0 1 10 -10 h${w - 20} a10 10 0 0 1 10 10 v4 h-${w} z`} style={{ fill: hex }} />
      {h > 60 && (
        <text className="zoneLabel center" x={cx} y={y + 26} textAnchor="middle">
          BOOTH
        </text>
      )}
      {pulse && kid && <circle key={kid} className="boothPulse" cx={cx} cy={cy} r={10} style={{ stroke: hex }} />}
      <circle className="boothKey" cx={cx} cy={cy} r={9} style={{ fill: hex, color: hex }} />
      <text className="emoji" x={cx} y={cy + 4} textAnchor="middle" fontSize={9}>
        🎟️
      </text>
      {h > 60 && (
        <text className="boothKid" x={cx} y={y + h - 8} textAnchor="middle">
          {kid ?? ""}
        </text>
      )}
    </g>
  );
}

export const Fan = memo(function Fan({
  gref,
  emoji,
  name,
  label,
  ring,
  vip,
  banned,
  targeted,
  pending,
  player,
  thief,
  onStage,
  dest,
  turnedAway,
  selected,
  onClick,
  static: isStatic,
}: {
  gref?: (el: SVGGElement | null) => void;
  emoji: string;
  name: string;
  label?: string;
  ring?: string;
  vip?: boolean;
  banned?: boolean;
  targeted?: boolean;
  pending?: boolean;
  player?: boolean;
  thief?: boolean;
  onStage: boolean;
  dest?: string;
  turnedAway?: boolean;
  selected?: boolean;
  onClick?: () => void;
  /** Drawn in the legend, at a fixed spot. */
  static?: boolean;
}) {
  const destW = dest ? dest.length * 4.1 + 10 : 0;
  return (
    <g
      ref={gref}
      className={`fan${thief ? " thief" : ""}${onClick ? " tappable" : ""}${dest ? " walking" : ""}`}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick();
      }}
    >
      {!isStatic && <title>{name}</title>}
      <g className={onStage ? "bob" : undefined} style={onStage ? { animationDelay: `${(name.length % 5) * -0.23}s` } : undefined}>
        <circle r={14} cy={3} className="hit" />
        {selected && <circle r={15.5} className="selRing" />}
        {player && <circle r={14} className="playerRing" />}
        <circle r={11} className={`avatar${ring ? "" : " noBand"}`} style={ring ? { stroke: keyHex(ring) } : undefined} />
        <text className="emoji" textAnchor="middle" dy={4.6} fontSize={13}>
          {emoji}
        </text>
        {vip && (
          <text className="emoji badge" x={8} y={-7} fontSize={8}>
            ⭐
          </text>
        )}
        {banned && (
          <text className="emoji badge" x={-16} y={-6} fontSize={8}>
            ⛔
          </text>
        )}
        {targeted && (
          <text className="emoji badge" x={-16} y={8} fontSize={8}>
            🎯
          </text>
        )}
        {pending && (
          <text className="emoji badge" x={8} y={9} fontSize={7.5}>
            ⏳
          </text>
        )}
        {turnedAway && (
          <g className={isStatic ? "xflash still" : "xflash"}>
            <circle r={11} />
            <text textAnchor="middle" dy={4.5}>
              ✗
            </text>
          </g>
        )}
        {label &&
          (player ? (
            <g className="youTag" transform="translate(0,18)">
              <rect x={-10} y={-4.5} width={20} height={9} rx={4.5} />
              <text textAnchor="middle" dy={2.6}>
                YOU
              </text>
            </g>
          ) : (
            <text className="fanName" textAnchor="middle" y={20.5}>
              {label}
            </text>
          ))}
        {dest && (
          <g className="destTag" transform="translate(15,-6)">
            <rect x={0} y={-6} width={destW} height={12} rx={6} />
            <text x={5} y={2.6}>
              {dest}
            </text>
          </g>
        )}
      </g>
    </g>
  );
});

// ---------- imperative dot painting ----------

function pool(g: SVGGElement, n: number, make: () => SVGElement) {
  while (g.childNodes.length < n) g.appendChild(make());
  for (let i = 0; i < g.childNodes.length; i++) {
    (g.childNodes[i] as SVGElement).style.display = i < n ? "" : "none";
  }
}

function paintDots(g: SVGGElement | null, dots: { x: number; y: number; kind: keyof typeof DOT_HEX; small: boolean; alpha: number }[]) {
  if (!g) return;
  pool(g, dots.length, () => {
    const el = document.createElementNS(SVGNS, "g");
    const halo = document.createElementNS(SVGNS, "circle");
    halo.setAttribute("class", "dotHalo");
    const core = document.createElementNS(SVGNS, "circle");
    core.setAttribute("class", "dotCore");
    el.append(halo, core);
    return el;
  });
  dots.forEach((d, i) => {
    const el = g.childNodes[i] as SVGGElement;
    const [halo, core] = el.childNodes as unknown as [SVGCircleElement, SVGCircleElement];
    const c = DOT_HEX[d.kind];
    el.setAttribute("transform", `translate(${d.x.toFixed(1)},${d.y.toFixed(1)})`);
    el.setAttribute("opacity", d.alpha.toFixed(2));
    halo.setAttribute("r", d.small ? "4.5" : "7.5");
    halo.setAttribute("fill", c);
    core.setAttribute("r", d.small ? "2" : "3.2");
    core.setAttribute("fill", c);
  });
}

function paintPuffs(g: SVGGElement | null, puffs: { x: number; y: number; k: number }[]) {
  if (!g) return;
  pool(g, puffs.length, () => {
    const el = document.createElementNS(SVGNS, "g");
    const ring = document.createElementNS(SVGNS, "circle");
    ring.setAttribute("class", "puffRing");
    const x = document.createElementNS(SVGNS, "text");
    x.setAttribute("class", "puffX");
    x.setAttribute("text-anchor", "middle");
    x.setAttribute("dy", "3.5");
    x.textContent = "✕";
    el.append(ring, x);
    return el;
  });
  puffs.forEach((p, i) => {
    const el = g.childNodes[i] as SVGGElement;
    const ring = el.childNodes[0] as SVGCircleElement;
    el.setAttribute("transform", `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
    el.setAttribute("opacity", (1 - p.k).toFixed(2));
    ring.setAttribute("r", (4 + 12 * p.k).toFixed(1));
    ring.setAttribute("stroke-width", (2.2 * (1 - p.k) + 0.4).toFixed(2));
  });
}
