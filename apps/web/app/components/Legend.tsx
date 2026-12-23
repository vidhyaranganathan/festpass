"use client";

import type { ReactNode } from "react";
import { DOT_HEX, type DotKind } from "../lib/theme";
import { BoothGlyph, Fan, GateGlyph } from "./FestivalMap";

const DOTS: { kind: DotKind; text: string }[] = [
  { kind: "req", text: "A fan asking a booth for a wristband, or to swap a voucher" },
  { kind: "enter", text: "A fan showing a wristband at a gate" },
  { kind: "sync", text: "A booth copying a change to the other venues" },
  { kind: "ok", text: "A yes: wristband given, or let in" },
  { kind: "deny", text: "A no: refused at the booth, or turned away" },
  { kind: "admin", text: "An organizer order (ban, VIP, new colour)" },
];

function Row({ art, title, children, w = 44 }: { art: ReactNode; title: string; children: ReactNode; w?: number }) {
  return (
    <li className="keyRow">
      <svg className="keyArt" viewBox={`0 0 ${w} 40`} width={w} height={40} aria-hidden>
        {art}
      </svg>
      <div>
        <strong>{title}</strong>
        <span>{children}</span>
      </div>
    </li>
  );
}

function MiniFan(props: Partial<Parameters<typeof Fan>[0]> & { x?: number }) {
  const { x = 22, ...rest } = props;
  return (
    <g transform={`translate(${x},16)`}>
      <Fan emoji="🧑🏻‍🦰" name="Sam" onStage={false} static {...rest} />
    </g>
  );
}

function MiniLink({ cls, badge }: { cls: string; badge?: string }) {
  return (
    <g className={`link ${cls}`}>
      <path d="M4 30 Q22 6 40 30" className="linkBase" />
      {cls !== "cut" && <path d="M4 30 Q22 6 40 30" className="linkFlow" />}
      <g className="tower" transform="translate(4,30)">
        <circle r={4} />
      </g>
      <g className="tower" transform="translate(40,30)">
        <circle r={4} />
      </g>
      {badge && (
        <g className="linkBadge" transform="translate(22,18)">
          <circle r={8} />
          <text className="emoji" textAnchor="middle" dy={3.5} fontSize={9}>
            {badge}
          </text>
        </g>
      )}
    </g>
  );
}

export function Legend({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <section id="legend" className={`legendCard${open ? " open" : ""}`} aria-label="How to read the map">
      <button className="legendHead" onClick={onToggle} aria-expanded={open}>
        <span className="legendTitle">
          <span className="emoji">🗺️</span> How to read the map
        </span>
        {!open && (
          <span className="legendChips" aria-hidden>
            {DOTS.map((d) => (
              <span key={d.kind} className="legendDot" style={{ background: DOT_HEX[d.kind], boxShadow: `0 0 6px ${DOT_HEX[d.kind]}` }} />
            ))}
          </span>
        )}
        <span className="chev">{open ? "Hide" : "Show"}</span>
      </button>

      {open && (
        <div className="legendBody">
          <p className="story">
            Fans travel between 3 venues to see their favourite artists. To get past a gate they need a wristband from a
            booth. Wristbands expire, so fans swap their voucher for a new one.
          </p>

          <div className="keyGroups">
            <div className="keyGroup">
              <h3>Places</h3>
              <ul>
                <Row title="Booth" art={<BoothGlyph x={6} y={1} w={32} h={38} kid="blue" />}>
                  Gives wristbands and vouchers. Its colour is the colour of the wristbands it hands out now.
                </Row>
                <Row title="Gate" w={84} art={<GateGlyph x={42} y={20} keys={["red", "blue"]} />}>
                  Checks wristbands. The dots are the colours it accepts.
                </Row>
                <Row
                  title="Main stage"
                  art={
                    <>
                      <rect className="stage main" x={3} y={6} width={38} height={28} rx={7} />
                      <rect x={3} y={6} width={38} height={28} rx={7} fill="url(#mainLight)" />
                      <rect className="setTrack" x={8} y={27} width={28} height={2} rx={1} />
                      <rect className="setBar" x={8} y={27} width={16} height={2} rx={1} />
                    </>
                  }
                >
                  Anyone with a valid wristband. Shows who plays now, a bar for how far the set is, and who is next.
                </Row>
                <Row
                  title="VIP stage"
                  art={
                    <>
                      <rect className="stage vip" x={3} y={6} width={38} height={28} rx={7} />
                      <rect x={3} y={6} width={38} height={28} rx={7} fill="url(#vipLight)" />
                      <text className="emoji" x={22} y={25} textAnchor="middle" fontSize={11}>
                        ⭐
                      </text>
                    </>
                  }
                >
                  Gold edge. Only wristbands with VIP get in.
                </Row>
                <Row title="Crowd" art={<rect className="crowd" x={3} y={6} width={38} height={28} rx={7} />}>
                  Fans waiting, getting wristbands, or between sets.
                </Row>
                <Row title="Links" art={<MiniLink cls="ok" />}>
                  Paths between venues. Fans walk along them, and booths copy their changes to each other over them.
                </Row>
              </ul>
            </div>

            <div className="keyGroup">
              <h3>Fans</h3>
              <ul>
                <Row title="A fan" art={<MiniFan ring="red" label="Sam" />}>
                  Avatar and first name. Tap one to see where they are going and why.
                </Row>
                <Row
                  title="Ring colour"
                  art={
                    <>
                      <MiniFan x={12} ring="blue" />
                      <MiniFan x={33} />
                    </>
                  }
                >
                  The colour of their wristband. A dashed grey ring means no wristband.
                </Row>
                <Row title="Walking" w={84} art={<MiniFan x={14} ring="red" dest="→ EU · Nova" />}>
                  On the way to another venue, and who they want to see.
                </Row>
                <Row title="Badges" w={84} art={
                  <>
                    <MiniFan x={14} ring="gold" vip />
                    <MiniFan x={44} ring="red" pending />
                    <MiniFan x={72} ring="red" turnedAway />
                  </>
                }>
                  ⭐ VIP. ⏳ waiting for a reply. ✗ just turned away at a gate.
                </Row>
                <Row title="Trouble" w={84} art={
                  <>
                    <MiniFan x={20} ring="red" banned />
                    <MiniFan x={58} ring="red" targeted />
                  </>
                }>
                  ⛔ banned. 🎯 a thief is after them.
                </Row>
                <Row title="You" art={<MiniFan ring="red" player label="You" emoji="🦊" />}>
                  Pink ring. Join the festival to play as a fan.
                </Row>
              </ul>
            </div>

            <div className="keyGroup">
              <h3>Dots are messages</h3>
              <ul className="dotList">
                {DOTS.map((d) => (
                  <li key={d.kind}>
                    <span className="legendDot big" style={{ background: DOT_HEX[d.kind], boxShadow: `0 0 8px ${DOT_HEX[d.kind]}` }} />
                    <span>{d.text}</span>
                  </li>
                ))}
                <li>
                  <span className="legendPuff" />
                  <span>A message got lost on the way</span>
                </li>
              </ul>
            </div>

            <div className="keyGroup">
              <h3>Trouble you can cause</h3>
              <p className="keyHint">Tap a venue or a fan, then use its buttons.</p>
              <ul>
                <Row title="Lag" art={<MiniLink cls="lag" badge="🐢" />}>
                  Messages to and from that venue crawl.
                </Row>
                <Row title="Cut off" art={<MiniLink cls="cut" badge="✂️" />}>
                  The venue is dimmed and nothing reaches it. Changes it misses stay missed.
                </Row>
                <Row
                  title="Restart"
                  art={
                    <>
                      <rect className="venueBox" x={3} y={4} width={38} height={32} rx={8} />
                      <rect className="restartFlash loop" x={3} y={4} width={38} height={32} rx={8} />
                    </>
                  }
                >
                  The venue flashes and forgets everything it knew.
                </Row>
                <Row title="New colour" w={84} art={<GateGlyph x={42} y={20} keys={["red"]} stale />}>
                  The booth changes wristband colour. A gate that hasn&apos;t heard yet turns amber with a !
                </Row>
                <Row
                  title="Bad Wi-Fi"
                  art={
                    <text className="emoji" x={22} y={27} textAnchor="middle" fontSize={20}>
                      📵
                    </text>
                  }
                >
                  Replies to fans get lost (red puffs). Top bar button.
                </Row>
                <Row title="Thief" art={<MiniFan ring="red" thief emoji="🦹" label="Thief" />}>
                  Steals a fan&apos;s voucher at their next swap and uses it at another venue.
                </Row>
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
