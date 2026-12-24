import type { CompanySnapshot } from "@festpass/company";
import { CENTRE, SIZE } from "./places";
import css from "./watch.module.css";

/** One office on the map. The 🚫 number is how many cancelled logins it has heard about. */
export function Office({
  office: o,
  onToggle,
  disabled,
}: {
  office: CompanySnapshot["offices"][number];
  onToggle: () => void;
  disabled: boolean;
}) {
  const [x, y] = CENTRE[o.name];
  return (
    <button
      className={`${css.office} ${o.cut ? css.cutOff : ""} ${o.locked ? css.locked : ""}`}
      style={{ left: `${x - SIZE.w / 2}%`, top: `${y - SIZE.h / 2}%`, width: `${SIZE.w}%`, height: `${SIZE.h}%` }}
      onClick={onToggle}
      disabled={disabled}
      aria-label={`${o.name} office, ${o.cut ? "cut off. Reconnect it" : "connected. Cut it off"}. Knows of ${o.cancelsKnown} cancelled logins${o.locked ? ". Doors locked" : ""}`}
    >
      <b>{o.name}</b>
      <span className={css.known} key={o.cancelsKnown}>
        🚫 {o.cancelsKnown}
      </span>
      {(o.locked || o.cut) && <em>{o.locked ? "🔒 Locked" : "Cut off"}</em>}
    </button>
  );
}
