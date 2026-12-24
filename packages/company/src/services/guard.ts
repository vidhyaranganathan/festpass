// Guard: checks the badge every time an agent uses a tool. Checks locally, never calls another office.
// Every decision is reported to the security agent.

import {
  CONFIG,
  OFFICES,
  type Address,
  type CancelList,
  type Flaw,
  type Office,
  type RefusalReason,
  type Service,
  type Setup,
} from "../contracts";
import { signBadge } from "../signing";

export function createGuard(opts: { office: Office; setup: Setup; reportTo: Address; flaws: ReadonlySet<Flaw> }): Service {
  let list: CancelList = { logins: [], employees: [] };
  let heard: Partial<Record<Office, number>> = {};

  /**
   * A confirmed cancel is held by at least 2 of the 3 offices. So a guard that has recently
   * heard from its own office plus one other must have heard from an office that knows about it.
   */
  function inTouch(now: number): boolean {
    const fresh = (o: Office) => heard[o] !== undefined && now - heard[o]! <= CONFIG.outOfTouchMs;
    return fresh(opts.office) && OFFICES.some((o) => o !== opts.office && fresh(o));
  }

  const locked = (now: number) =>
    opts.setup === "check-in" && !opts.flaws.has("never-stops-trusting") && !inTouch(now);

  return {
    inspect: (now) => ({ locked: locked(now) }),
    handle(env, ctx) {
      const m = env.msg;
      if (m.type === "Apply") {
        list = m.list;
        heard = m.heard;
        return;
      }
      if (m.type !== "UseTool") return;

      const { badge } = m;
      const now = ctx.now();
      const check = (): RefusalReason | undefined => {
        if (opts.flaws.has("refuse-everyone")) return "not allowed";
        if (badge.sig !== signBadge(badge) && !opts.flaws.has("edited-badges-ok")) return "badge edited";
        if (badge.exp <= now) return "badge expired";
        if (!badge.tools.includes(m.tool) && !opts.flaws.has("any-tool")) return "not allowed";
        if (opts.setup !== "trust-badge") {
          if (list.employees.includes(badge.employee)) return "employee blocked";
          if (list.logins.includes(badge.loginId)) return "login ended";
        }
        if (locked(now)) return "office out of touch";
        return undefined;
      };

      const refused = check();
      if (refused) ctx.send(env.from, { type: "Refused", reqId: m.reqId, reason: refused });
      else {
        ctx.send(`${opts.office}/tools`, {
          type: "RunTool",
          reqId: m.reqId,
          replyTo: env.from,
          badge,
          tool: m.tool,
          taskId: m.taskId,
          target: m.target,
        });
      }
      ctx.send(opts.reportTo, {
        type: "Audit",
        record: { t: now, office: opts.office, employee: badge.employee, loginId: badge.loginId, tool: m.tool, taskId: m.taskId, refused },
      });
    },
  };
}
