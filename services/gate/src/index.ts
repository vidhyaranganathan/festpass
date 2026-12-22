// Gate service: stage guards that check wristbands (like an API checking JWTs).
// Checks locally only: key colour, expiry, VIP scope. Never calls auth.

import { KEY_COLOURS, type Envelope, type Region } from "@festpass/contracts";
import type { Service, ServiceCtx } from "@festpass/runtime";

export function createGate(opts: { region: Region }): Service {
  // NAIVE: one cached colour. A rotation replaces it, so older wristbands
  // are rejected at once, and regions that haven't heard yet reject new ones.
  let keys: string[] = [KEY_COLOURS[0]];
  let keyIndex = 0;

  return {
    name: "gate",
    inspect: () => ({ keys: [...keys] }),
    handle(env: Envelope, ctx: ServiceCtx) {
      const m = env.msg;
      if (m.type === "Apply") {
        if (m.change.kind === "key_rotated" && m.change.index > keyIndex) {
          keyIndex = m.change.index;
          keys = [m.change.kid];
          ctx.log("gate_keys_updated", { keys: [...keys] });
        }
        // NAIVE: bans and VIP changes are ignored. The gate trusts the wristband.
        return;
      }
      if (m.type !== "Enter") return;

      const w = m.wristband;
      const reject = (reason: string) => {
        ctx.send(env.from, { type: "Rejected", stage: m.stage, reason });
        ctx.log("rejected", { fan: w.fan, stage: m.stage, reason, kid: w.kid, exp: w.exp, wristbandId: w.id });
      };
      if (!keys.includes(w.kid)) return reject("unknown key");
      if (w.exp <= ctx.now()) return reject("expired");
      if (m.stage === "vip" && !w.vip) return reject("not VIP");

      ctx.send(env.from, { type: "Admitted", stage: m.stage });
      ctx.log("admitted", { fan: w.fan, stage: m.stage, kid: w.kid, wristbandId: w.id });
    },
  };
}
