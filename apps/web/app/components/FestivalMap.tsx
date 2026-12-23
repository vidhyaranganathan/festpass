"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { REGIONS, type Region, type Snapshot } from "@festpass/world";
import {
  BOOTH_PT,
  GATE_PT,
  PHONE,
  STAND,
  VENUE_H,
  VENUE_W,
  WIDE,
  ZONE,
  gridSlots,
  linkFor,
  quad,
  towerPt,
  venuePt,
  type MapLayout,
  type Pt,
} from "../lib/geometry";
import { DotEngine } from "../lib/dots";
import { DOT_HEX, LEGEND, REGION_FLAG, keyHex } from "../lib/theme";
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

interface Placed {
  id: string;
  p: Pt;
  region: Region;
  onStage: boolean;
}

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

  // ---- where everyone stands ----
  const thiefVisible = snap ? snap.thief.holding || api.vclock - api.thiefSeenAt < 12_000 : false;
  const placed = useMemo(() => {
    const out = new Map<string, Placed>();
    if (!snap) return out;
    const zones = new Map<string, string[]>();
    const put = (key: string, id: string) => {
      const list = zones.get(key) ?? [];
      list.push(id);
      zones.set(key, list);
    };
    for (const f of snap.fans) {
      const o = api.outcomes.get(f.id);
      const zone = o && o.ok && o.region === f.region ? o.stage : "crowd";
      put(`${f.region}:${zone}`, f.id);
    }
    if (thiefVisible) {
      const o = api.thiefOutcome;
      const zone = o && o.ok && o.region === snap.thief.region ? o.stage : "crowd";
      put(`${snap.thief.region}:${zone}`, "thief");
    }
    for (const [key, ids] of zones) {
      const [region, zone] = key.split(":") as [Region, "main" | "vip" | "crowd"];
      const r = STAND[zone];
      const v = L.venue[region];
      const slots = gridSlots({ x: v.x + r.x, y: v.y + r.y, w: r.w, h: r.h }, ids.length);
      ids.forEach((id, i) => out.set(id, { id, p: slots[i], region, onStage: zone !== "crowd" }));
    }
    return out;
  }, [snap, api.outcomes, api.thiefOutcome, thiefVisible, L]);

  // ---- moving dots, drawn outside React at 60fps ----
  const dotsRef = useRef<SVGGElement>(null);
  const puffsRef = useRef<SVGGElement>(null);
  const engine = useRef(new DotEngine());
  const geo = useRef({ L, placed, snap });
  geo.current = { L, placed, snap };

  useEffect(() => {
    engine.current.clear();
  }, [api.gen, L]);

  useEffect(() => {
    const resolver = {
      at(addr: string) {
        const { L, placed, snap } = geo.current;
        if (addr === "admin") return { p: L.hq, region: "US" as Region };
        if (addr.startsWith("fan/") || addr === "thief") {
          const id = addr === "thief" ? "thief" : addr.slice(4);
          const pl = placed.get(id);
          if (pl) return { p: pl.p, region: pl.region };
          const region = addr === "thief" ? snap?.thief.region : snap?.fans.find((f) => f.id === id)?.region;
          if (!region) return undefined;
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
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelect(null);
          }}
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
              const pl = placed.get(f.id);
              if (!pl) return null;
              const o = api.outcomes.get(f.id);
              const turnedAway = !!o && !o.ok && o.region === f.region && api.vclock - o.at < 1500;
              return (
                <Fan
                  key={f.id}
                  p={pl.p}
                  emoji={f.emoji}
                  name={f.name}
                  ring={f.wristband?.kid}
                  vip={!!f.wristband?.vip}
                  banned={f.bannedNotice}
                  targeted={f.targeted}
                  pending={!!f.pending}
                  player={f.isPlayer}
                  onStage={pl.onStage}
                  turnedAway={turnedAway}
                  selected={selFan === f.id}
                  onClick={() => onSelect({ kind: "fan", id: f.id })}
                />
              );
            })}
            {thiefVisible && placed.get("thief") && (
              <Fan
                key="thief"
                p={placed.get("thief")!.p}
                emoji="🦹"
                name="The thief"
                thief
                onStage={placed.get("thief")!.onStage}
              />
            )}
          </g>
          <g ref={dotsRef} className="dots" />
          <g ref={puffsRef} className="puffs" />
        </svg>
        {snap && snap.wifiDrop > 0 && (
          <div className="mapChip bad">📵 Bad Wi-Fi: replies to fans can get lost</div>
        )}
      </div>
      <ul className="legend" aria-label="Legend">
        {LEGEND.map((l) => (
          <li key={l.kind}>
            {l.kind === "lost" ? (
              <span className="legendPuff" />
            ) : (
              <span className="legendDot" style={{ background: DOT_HEX[l.kind], boxShadow: `0 0 8px ${DOT_HEX[l.kind]}` }} />
            )}
            {l.label}
          </li>
        ))}
      </ul>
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
  const chips: string[] = [];
  if (info?.lagMs) chips.push(`🐢 ${info.lagMs >= 1000 ? `${info.lagMs / 1000}s` : `${info.lagMs}ms`}`);
  if (info?.cut) chips.push("✂️ cut off");
  const boothHex = keyHex(info?.kid);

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
      {chips.length > 0 && (
        <text className={`venueChips${info?.cut ? " bad" : ""}`} x={VENUE_W - 10} y={20} textAnchor="end">
          {chips.join("  ")}
        </text>
      )}

      {/* stages */}
      <rect className="stage main" x={ZONE.main.x} y={ZONE.main.y} width={ZONE.main.w} height={ZONE.main.h} rx={10} />
      <rect x={ZONE.main.x} y={ZONE.main.y} width={ZONE.main.w} height={ZONE.main.h} rx={10} fill="url(#mainLight)" />
      <text className="zoneLabel" x={ZONE.main.x + 8} y={ZONE.main.y + 11}>
        MAIN STAGE
      </text>
      <rect className="stage vip" x={ZONE.vip.x} y={ZONE.vip.y} width={ZONE.vip.w} height={ZONE.vip.h} rx={10} />
      <rect x={ZONE.vip.x} y={ZONE.vip.y} width={ZONE.vip.w} height={ZONE.vip.h} rx={10} fill="url(#vipLight)" />
      <text className="zoneLabel gold" x={ZONE.vip.x + 8} y={ZONE.vip.y + 11}>
        VIP
      </text>

      {/* gate */}
      <line className="fence" x1={ZONE.gate.x} x2={ZONE.gate.x + ZONE.gate.w} y1={GATE_PT.y} y2={GATE_PT.y} />
      <g transform={`translate(${GATE_PT.x},${GATE_PT.y})`} className={`gate${stale ? " stale" : ""}`}>
        <rect x={-40} y={-10} width={80} height={20} rx={10} />
        <text className="gateLabel" x={-31} y={3.5}>
          GATE
        </text>
        {(info?.keys ?? []).slice(0, 4).map((k, i) => (
          <circle key={k + i} cx={14 + i * 9} cy={0} r={4} fill={keyHex(k)} className="keyDot" />
        ))}
        {stale && (
          <text className="staleMark" x={44} y={4}>
            !
          </text>
        )}
      </g>

      {/* crowd */}
      <rect className="crowd" x={ZONE.crowd.x} y={ZONE.crowd.y} width={ZONE.crowd.w} height={ZONE.crowd.h} rx={10} />
      <text className="zoneLabel" x={ZONE.crowd.x + 8} y={ZONE.crowd.y + 11}>
        CROWD
      </text>

      {/* booth */}
      <g className="booth">
        <rect className="boothBody" x={ZONE.booth.x} y={ZONE.booth.y} width={ZONE.booth.w} height={ZONE.booth.h} rx={10} />
        <path
          className="awning"
          d={`M${ZONE.booth.x} ${ZONE.booth.y + 10} a10 10 0 0 1 10 -10 h${ZONE.booth.w - 20} a10 10 0 0 1 10 10 v4 h-${ZONE.booth.w} z`}
          style={{ fill: boothHex }}
        />
        <text className="zoneLabel center" x={BOOTH_PT.x} y={ZONE.booth.y + 26} textAnchor="middle">
          BOOTH
        </text>
        {info?.kid && info.kid !== "red" && (
          <circle key={info.kid} className="boothPulse" cx={BOOTH_PT.x} cy={BOOTH_PT.y + 6} r={10} style={{ stroke: boothHex }} />
        )}
        <circle className="boothKey" cx={BOOTH_PT.x} cy={BOOTH_PT.y + 6} r={9} style={{ fill: boothHex, color: boothHex }} />
        <text className="emoji" x={BOOTH_PT.x} y={BOOTH_PT.y + 10} textAnchor="middle" fontSize={9}>
          🎟️
        </text>
        <text className="boothKid" x={BOOTH_PT.x} y={ZONE.booth.y + ZONE.booth.h - 8} textAnchor="middle">
          {info?.kid ?? ""}
        </text>
      </g>

      {/* sync tower */}
      <g className="tower" transform={`translate(${tw.x},${tw.y})`}>
        <circle r={7} />
        <circle r={2.4} className="towerCore" />
      </g>
    </g>
  );
}

const Fan = memo(function Fan({
  p,
  emoji,
  name,
  ring,
  vip,
  banned,
  targeted,
  pending,
  player,
  thief,
  onStage,
  turnedAway,
  selected,
  onClick,
}: {
  p: Pt;
  emoji: string;
  name: string;
  ring?: string;
  vip?: boolean;
  banned?: boolean;
  targeted?: boolean;
  pending?: boolean;
  player?: boolean;
  thief?: boolean;
  onStage: boolean;
  turnedAway?: boolean;
  selected?: boolean;
  onClick?: () => void;
}) {
  return (
    <g
      className={`fan${thief ? " thief" : ""}${onClick ? " tappable" : ""}`}
      style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      <title>{name}</title>
      <g className={onStage ? "bob" : undefined} style={onStage ? { animationDelay: `${(name.length % 5) * -0.23}s` } : undefined}>
        <circle r={14} className="hit" />
        {selected && <circle r={15.5} className="selRing" />}
        {player && <circle r={14} className="playerRing" />}
        <circle
          r={11}
          className={`avatar${ring ? "" : " noBand"}`}
          style={ring ? { stroke: keyHex(ring) } : undefined}
        />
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
          <text className="emoji badge" x={-16} y={12} fontSize={8}>
            🎯
          </text>
        )}
        {pending && (
          <text className="emoji badge" x={9} y={12} fontSize={7.5}>
            ⏳
          </text>
        )}
        {turnedAway && (
          <g className="xflash">
            <circle r={11} />
            <text textAnchor="middle" dy={4.5}>
              ✗
            </text>
          </g>
        )}
        {player && (
          <g className="youTag" transform="translate(0,14)">
            <rect x={-11} y={-4.5} width={22} height={9} rx={4.5} />
            <text textAnchor="middle" dy={2.6}>
              YOU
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
