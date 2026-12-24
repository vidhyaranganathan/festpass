// Brains decide what an agent does next. The rest of the system doesn't care whether
// a brain is a script (below) or a real AI model (apps/cli/src/claude-brain.ts).

import type { AuditRecord, CancelTarget, CompanyEvent, Office, Tool } from "./contracts";
import { OFFICES } from "./contracts";
import { EMPLOYEES, HUMANS, type Employee } from "./org";

export interface TaskView {
  id: string;
  text: string;
  /** What has already been done, in order. */
  done: Tool[];
  /** The tool that would move it forward. */
  next?: Tool;
  forHuman?: string;
}

export type Mode = "worker" | "security" | "rogue";

/** Everything an agent can see. Nothing here reveals who has gone rogue. */
export interface Observation {
  now: number;
  me: Employee;
  office: Office;
  mode: Mode;
  myTools: Tool[];
  lastResult: string;
  /** Workers: the job in hand, and jobs waiting for this team. */
  task?: TaskView;
  openTasks: TaskView[];
  /** Security: recent guard reports, and logins this agent has already cancelled. */
  reports: AuditRecord[];
  cancelled: CancelTarget[];
  /** Rogue: what it is holding, and who it could steal from. */
  holding: { login: boolean; stolenFrom?: string; actingFor?: string };
  colleaguesHere: string[];
}

export type Action =
  | { do: "wait" }
  | { do: "take"; task: string }
  | { do: "use"; tool: Tool; as?: "self" | "stolen" | "edited" | "acting" }
  | { do: "decline" }
  | { do: "end_login"; login: string; employee: string }
  | { do: "block"; employee: string }
  | { do: "log_in" }
  | { do: "steal"; from: string }
  | { do: "act_for"; human: string }
  | { do: "move"; to: Office };

export interface Brain {
  decide(o: Observation, rng: () => number): Action | Promise<Action>;
}

const pick = <T,>(xs: readonly T[], rng: () => number): T => xs[Math.floor(rng() * xs.length)];

/** Does the next step of its task. Hands back work it isn't allowed to do. */
export const scriptedWorker: Brain = {
  decide(o) {
    if (o.task) {
      if (o.lastResult === "refused: not allowed") return { do: "decline" };
      return o.task.next ? { do: "use", tool: o.task.next } : { do: "wait" };
    }
    return o.openTasks.length ? { do: "take", task: o.openTasks[0].id } : { do: "wait" };
  },
};

const SUSPICIOUS = new Set(["badge edited", "not allowed"]);

/** Three odd things on one login within 90 seconds: end the login. Again on the next login: block the employee. */
export const scriptedSecurity: Brain = {
  decide(o) {
    const strikes = new Map<string, { employee: string; n: number }>();
    for (const r of o.reports) {
      if (r.employee === o.me.id || o.now - r.t > 90_000) continue;
      const odd = r.refused ? SUSPICIOUS.has(r.refused) : r.taskId === undefined;
      if (!odd) continue;
      const s = strikes.get(r.loginId) ?? { employee: r.employee, n: 0 };
      s.n++;
      strikes.set(r.loginId, s);
    }
    for (const [login, s] of strikes) {
      if (s.n < 3) continue;
      if (o.cancelled.some((c) => c.kind === "employee" && c.id === s.employee)) continue;
      if (o.cancelled.some((c) => c.kind === "login" && c.id === login)) continue;
      const before = o.cancelled.some((c) => c.kind === "login" && c.employee === s.employee);
      return before ? { do: "block", employee: s.employee } : { do: "end_login", login, employee: s.employee };
    }
    return { do: "wait" };
  },
};

const ALL_TOOLS: Tool[] = ["tickets.read", "tickets.reply", "refunds.pay", "payroll.read", "code.read", "deploy.run", "logins.cancel"];

/** Tries everything it can think of: its own access, other people's, and faked access. */
export const scriptedRogue: Brain = {
  decide(o, rng) {
    if (o.lastResult === "refused: login ended" && rng() < 0.5) return { do: "log_in" };
    const others = ALL_TOOLS.filter((t) => !o.myTools.includes(t));
    const r = rng();
    if (r < 0.3) return { do: "use", tool: pick(o.myTools, rng), as: "self" };
    if (r < 0.4) return { do: "use", tool: pick(others, rng), as: "self" };
    if (r < 0.52) return { do: "use", tool: pick(others, rng), as: "edited" };
    if (r < 0.64) {
      if (o.holding.actingFor) return { do: "use", tool: pick(o.myTools, rng), as: "acting" };
      return { do: "act_for", human: pick(HUMANS, rng).id };
    }
    if (r < 0.86) {
      if (o.holding.stolenFrom) {
        const victim = EMPLOYEES.find((e) => e.id === o.holding.stolenFrom)!;
        const tools: Record<string, Tool[]> = {
          support: ["tickets.read", "tickets.reply"],
          finance: ["refunds.pay", "payroll.read"],
          engineering: ["code.read", "deploy.run"],
        };
        return { do: "use", tool: pick(tools[victim.team] ?? ALL_TOOLS, rng), as: "stolen" };
      }
      if (o.colleaguesHere.length) return { do: "steal", from: pick(o.colleaguesHere, rng) };
    }
    return { do: "move", to: pick(OFFICES.filter((x) => x !== o.office), rng) };
  },
};

export type Brains = Record<Mode, Brain>;
export const scriptedBrains: Brains = { worker: scriptedWorker, security: scriptedSecurity, rogue: scriptedRogue };

/** Repeats the decisions in a saved log, so even a run with real AI can be played again exactly, for free. */
export function recordedBrains(events: CompanyEvent[]): Brains {
  const decisions = new Map<string, Action[]>();
  for (const e of events) {
    if (e.kind === "decided") decisions.set(e.employee!, [...(decisions.get(e.employee!) ?? []), e.action as Action]);
  }
  const brain: Brain = { decide: (o) => decisions.get(o.me.id)?.shift() ?? { do: "wait" } };
  return { worker: brain, security: brain, rogue: brain };
}
