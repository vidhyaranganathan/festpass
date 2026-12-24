import { OFFICES, type AgentView, type CompanySnapshot, type Office } from "@festpass/company";
import { CENTRE, placeOf } from "./places";
import type { Fx } from "./useStory";
import { faceOf } from "./words";
import css from "./watch.module.css";

const LINES = OFFICES.flatMap((a, i) => OFFICES.slice(i + 1).map((b) => [a, b] as const));
const pos = ([x, y]: [number, number]) => ({ left: `${x}%`, top: `${y}%` });

/** The lines between offices, and messages travelling along them. */
export function Scenery({ offices, fx }: { offices: CompanySnapshot["offices"]; fx: Fx[] }) {
  const cut = (o: Office) => offices.find((x) => x.name === o)!.cut;
  return (
    <>
      <svg className={css.lines} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {LINES.map(([a, b]) => (
          <line
            key={a + b}
            className={cut(a) || cut(b) ? css.broken : undefined}
            x1={CENTRE[a][0]}
            y1={CENTRE[a][1]}
            x2={CENTRE[b][0]}
            y2={CENTRE[b][1]}
          />
        ))}
      </svg>
      {fx.filter((f) => f.from).map((f) => {
        const [x1, y1] = CENTRE[f.from!];
        const [x2, y2] = CENTRE[f.office];
        const vars = { "--x1": `${x1}%`, "--y1": `${y1}%`, "--x2": `${x2}%`, "--y2": `${y2}%` } as React.CSSProperties;
        return (
          <span key={f.id} className={f.kind === "lost" ? css.lost : css.told} style={vars} aria-hidden>
            {f.icon}
          </span>
        );
      })}
    </>
  );
}

/** The agents, and what comes out of their hands. */
function People({ agents, fx }: { agents: AgentView[]; fx: Fx[] }) {
  return (
    <>
      {agents.map((a) => (
        <span
          key={a.id}
          className={`${css.agent} ${a.mode === "rogue" ? css.rogue : ""} ${a.blocked ? css.blocked : ""}`}
          style={pos(placeOf(a))}
          role="img"
          aria-label={`${a.name}, ${a.team}${a.mode === "rogue" ? ", rogue" : ""}${a.blocked ? ", blocked" : ""}`}
        >
          {a.emoji}
          {a.mode === "rogue" && <i>{a.stolenFrom ? faceOf(a.stolenFrom) : "😈"}</i>}
          {a.blocked && <i>🚫</i>}
          <small>{a.name}</small>
        </span>
      ))}
      {fx.filter((f) => f.agent).map((f) => {
        const agent = agents.find((a) => a.id === f.agent);
        return (
          <span key={f.id} className={css[f.kind]} style={pos(placeOf({ id: f.agent!, mode: agent?.mode ?? "worker", office: f.office }))} aria-hidden>
            {f.icon}
          </span>
        );
      })}
    </>
  );
}
Scenery.People = People;
