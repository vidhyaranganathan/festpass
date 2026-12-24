// Login service: checks passwords, and swaps logins for short-lived badges.
// One per office. It refuses anything on its office's copy of the cancel list.

import { CONFIG, type Flaw, type Office, type RefusalReason, type Service, type Tool } from "../contracts";
import { employeeTools, humanTools, teamOf } from "../org";
import { signBadge, signLogin, signSlip } from "../signing";

export function createLogin(opts: { office: Office; passwords: Record<string, string>; flaws: ReadonlySet<Flaw> }): Service {
  let endedLogins = new Set<string>();
  let blocked = new Set<string>();

  return {
    handle(env, ctx) {
      const m = env.msg;
      if (m.type === "Apply") {
        endedLogins = new Set(m.list.logins);
        blocked = new Set(m.list.employees);
        return;
      }
      if (opts.flaws.has("login-silent")) return;

      switch (m.type) {
        case "LogIn": {
          const refuse = (reason: RefusalReason) => ctx.send(env.from, { type: "Refused", reqId: m.reqId, reason });
          if (opts.passwords[m.employee] !== m.password) return refuse("wrong password");
          if (blocked.has(m.employee)) return refuse("employee blocked");
          const login = { id: ctx.newId("login"), employee: m.employee };
          ctx.send(env.from, { type: "LogInOk", reqId: m.reqId, login: { ...login, sig: signLogin(login) } });
          return;
        }
        case "GetBadge": {
          const refuse = (reason: RefusalReason) => ctx.send(env.from, { type: "Refused", reqId: m.reqId, reason });
          const { login } = m;
          if (login.sig !== signLogin(login)) return refuse("bad login");
          if (blocked.has(login.employee)) return refuse("employee blocked");
          if (endedLogins.has(login.id)) return refuse("login ended");

          let tools: Tool[] = employeeTools(login.employee);
          if (m.actFor) {
            const slipOk =
              m.slip !== undefined &&
              m.slip.sig === signSlip(m.slip) &&
              m.slip.human === m.actFor &&
              m.slip.team === teamOf(login.employee) &&
              m.slip.exp > ctx.now();
            if (!slipOk && !opts.flaws.has("no-slip-needed")) return refuse("no permission slip");
            // Acting for someone: only what BOTH the agent and that person may use.
            if (!opts.flaws.has("boss-limits-ignored")) {
              const theirs = humanTools(m.actFor);
              tools = tools.filter((t) => theirs.includes(t));
            }
          }
          const badge = {
            id: ctx.newId("badge"),
            loginId: login.id,
            employee: login.employee,
            tools,
            actingFor: m.actFor,
            exp: ctx.now() + CONFIG.badgeMs,
          };
          ctx.send(env.from, { type: "BadgeOk", reqId: m.reqId, badge: { ...badge, sig: signBadge(badge) } });
          return;
        }
        case "AskSlip": {
          // Only the person themselves can sign a slip.
          if (env.from !== `human/${m.human}`) return;
          const slip = { human: m.human, team: m.team, exp: ctx.now() + CONFIG.slipMs };
          ctx.send(env.from, { type: "SlipOk", reqId: m.reqId, slip: { ...slip, sig: signSlip(slip) } });
          return;
        }
      }
    },
  };
}
