"use client";

import type { LogEvent } from "@festpass/world";
import { describe } from "../lib/describe";
import { DOT_HEX, dotKind, fmtStamp } from "../lib/theme";
import type { World } from "./useWorld";

/** One request, hop by hop, in the order it happened. */
export function TraceView({ world, traceId, title, icon }: { world: World | null; traceId: string; title: string; icon: string }) {
  const events: LogEvent[] = world ? world.trace(traceId) : [];
  const name = (id?: unknown) => (typeof id === "string" ? world?.fans.get(id)?.name ?? id : "Someone");
  const ctx = { name, cutOf: () => undefined };
  const hops = events.filter((e) => e.kind === "msg" || e.kind === "msg_dropped").length;
  const t0 = events[0]?.t ?? 0;
  const t1 = events[events.length - 1]?.t ?? 0;

  return (
    <>
      <header className="panelHead">
        <span className="bigAvatar venueAvatar">{icon}</span>
        <div>
          <h2 className="traceTitle">{title}</h2>
          <p className="sub">
            Trace <code>{traceId}</code> · {hops} {hops === 1 ? "hop" : "hops"} · {Math.round(t1 - t0)} ms
          </p>
        </div>
      </header>
      {events.length === 0 ? (
        <p className="muted">This request has scrolled out of the log.</p>
      ) : (
        <ol className="trace">
          {events.map((e, i) => {
            if (e.kind === "msg" || e.kind === "msg_dropped") {
              const lost = e.kind === "msg_dropped";
              const c = lost ? DOT_HEX.deny : DOT_HEX[dotKind(String(e.type))];
              return (
                <li key={i} className={`hop${lost ? " lost" : ""}`}>
                  <span className="tStamp">{fmtStamp(e.t)}</span>
                  <span className="hopDot" style={{ background: c, boxShadow: `0 0 6px ${c}` }} />
                  <span className="hopPath">
                    {String(e.from)} <span className="arrow">→</span> {String(e.to)}
                  </span>
                  <span className="hopType">
                    {String(e.type)}
                    {lost && <em> lost ({String(e.reason) === "festival wifi" ? "bad Wi-Fi" : "cut off"})</em>}
                  </span>
                </li>
              );
            }
            const d = describe(e, ctx);
            return (
              <li key={i} className="note">
                <span className="tStamp">{fmtStamp(e.t)}</span>
                <span className="noteDot" />
                <span className="noteText">
                  {d ? `${d.icon} ${d.text}` : e.kind.replace(/_/g, " ")}
                  {e.service ? <span className="muted"> · {String(e.region)}/{String(e.service)}</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
