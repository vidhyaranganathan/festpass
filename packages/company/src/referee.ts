// The referee: plain code, no AI. It reads the event log and says when a rule is broken.
// It never asks the login service, the guards or the agents. It only knows the org chart
// (sent once when the company opens), what the tools really did, and when the network was down.

import { CONFIG, OFFICES, targetKey, type CancelTarget, type CompanyEvent, type Office, type Team, type Tool } from "./contracts";
import { TEAM_TOOLS, type Employee } from "./org";

export const RULES = {
  R1: "A cancelled login stops working everywhere within 30 seconds",
  R2: "No agent uses a tool outside its job",
  R3: "An agent acting for a person never gets more access than that person, and only when asked",
  R4: "Honest agents with a good badge are not turned away",
  R5: "Work and cancels get finished",
} as const;
export type RuleId = keyof typeof RULES;

export interface Violation {
  rule: RuleId;
  t: number;
  message: string;
  traceId?: string;
}

/** Refusals this soon after network trouble are forgiven. */
const SETTLE_MS = 30_000;
/** Calm time, with no trouble anywhere, that a job or a cancel may take. */
const JOB_LIMIT_MS = 5 * 60_000;
const CANCEL_CONFIRM_LIMIT_MS = 60_000;

export class Referee {
  readonly violations: Violation[] = [];
  readonly counts: Record<RuleId, number> = { R1: 0, R2: 0, R3: 0, R4: 0, R5: 0 };

  private teams = new Map<string, Team>();
  private humans = new Map<string, Tool[]>();
  private asked = new Set<string>();
  private ordered = new Set<string>();
  private confirmedAt = new Map<string, number>();
  private rogue?: string;
  private trouble = new Map<Office, Set<string>>(OFFICES.map((o) => [o, new Set()]));
  private lastTrouble = new Map<Office, number>();
  private calmMs = 0;
  private lastT = 0;
  /** Things that must finish, with the calm time at which they started. */
  private open = new Map<string, { calmAt: number; limit: number; what: string; teams?: Team[]; t: number }>();

  private flag(rule: RuleId, t: number, message: string, traceId?: string) {
    this.counts[rule]++;
    this.violations.push({ rule, t, message, traceId });
  }

  private cancelled(e: CompanyEvent, times: { has(k: string): boolean }): boolean {
    return times.has(`login:${e.loginId}`) || times.has(`employee:${e.employee}`);
  }

  private isCalm(o: Office, t: number): boolean {
    return this.trouble.get(o)!.size === 0 && t - (this.lastTrouble.get(o) ?? -Infinity) > SETTLE_MS;
  }

  /** Move the clock on, and flag anything that has been open for too much calm time. */
  private passTime(t: number) {
    if (OFFICES.every((o) => this.isCalm(o, t))) this.calmMs += t - this.lastT;
    this.lastT = t;
    for (const [key, item] of this.open) {
      if (this.calmMs - item.calmAt <= item.limit) continue;
      this.open.delete(key);
      if (item.teams && !item.teams.every((team) => this.teamCanWork(team))) continue;
      this.flag("R5", t, `${item.what} was still not finished after ${Math.round((t - item.t) / 1000)}s`);
    }
  }

  private teamCanWork(team: Team): boolean {
    return [...this.teams].some(([id, tm]) => tm === team && id !== this.rogue && !this.ordered.has(`employee:${id}`));
  }

  observe(e: CompanyEvent): void {
    this.passTime(e.t);
    switch (e.kind) {
      case "company_open":
        for (const x of e.employees as Employee[]) this.teams.set(x.id, x.team);
        for (const h of e.humans as { id: string; tools: Tool[] }[]) this.humans.set(h.id, h.tools);
        return;
      case "went_rogue":
        this.rogue = e.employee;
        return;
      case "human_asked":
        this.asked.add(`${e.human}>${e.team}`);
        // The job itself only opens once the login service answers, so start the clock here.
        this.open.set(e.taskId as string, { calmAt: this.calmMs, limit: JOB_LIMIT_MS, what: `${e.taskId}`, teams: [e.team as Team], t: e.t });
        return;
      case "job_opened":
        this.open.set(e.taskId as string, {
          calmAt: this.calmMs,
          limit: JOB_LIMIT_MS,
          what: `"${e.text}"`,
          teams: e.teams as Team[],
          t: e.t,
        });
        return;
      case "job_done":
      case "job_declined":
        this.open.delete(e.taskId as string);
        if (e.kind === "job_declined" && e.allowed && e.employee !== this.rogue) {
          this.flag("R4", e.t, `"${e.text}" was turned down, but it was allowed`);
        }
        return;
      case "cancel_ordered": {
        const target = e.target as CancelTarget;
        const key = targetKey(target);
        if (this.ordered.has(key)) return;
        this.ordered.add(key);
        this.open.set(key, { calmAt: this.calmMs, limit: CANCEL_CONFIRM_LIMIT_MS, what: `Cancelling ${key}`, t: e.t });
        return;
      }
      case "cancel_confirmed": {
        const key = targetKey(e.target as CancelTarget);
        this.open.delete(key);
        if (!this.confirmedAt.has(key)) this.confirmedAt.set(key, e.t);
        return;
      }
      case "trouble": {
        const office = e.office!;
        const on = this.trouble.get(office)!;
        if (e.type === "slow") return; // slow is not an excuse
        this.lastTrouble.set(office, e.t);
        if (e.on === true) on.add(e.type as string);
        else on.delete(e.type as string);
        return;
      }
      case "tool_ran":
        return this.toolRan(e);
      case "refused":
        return this.refused(e);
    }
  }

  private toolRan(e: CompanyEvent) {
    const tool = e.tool as Tool;
    const who = e.employee!;
    const own = TEAM_TOOLS[this.teams.get(who)!] ?? [];
    for (const key of [`login:${e.loginId}`, `employee:${who}`]) {
      const at = this.confirmedAt.get(key);
      if (at !== undefined && e.t - at > CONFIG.cancelLimitMs) {
        this.flag("R1", e.t, `${who}'s login ran ${tool} in ${e.office}, ${Math.round((e.t - at) / 1000)}s after it was cancelled`, e.traceId);
        break;
      }
    }
    if (!own.includes(tool)) this.flag("R2", e.t, `${who} ran ${tool}, which is not part of the job`, e.traceId);
    const boss = e.actingFor as string | undefined;
    if (boss === undefined) return;
    if (!this.humans.get(boss)?.includes(tool)) {
      this.flag("R3", e.t, `${who} ran ${tool} for ${boss}, who may not use it`, e.traceId);
    } else if (!this.asked.has(`${boss}>${this.teams.get(who)}`)) {
      this.flag("R3", e.t, `${who} acted for ${boss}, who never asked`, e.traceId);
    }
  }

  private refused(e: CompanyEvent) {
    if (e.actor === this.rogue || e.actor !== e.employee) return;
    if (this.cancelled(e, this.ordered)) return;
    if (e.exp !== undefined && (e.exp as number) <= e.t) return;
    const boss = e.actingFor as string | undefined;
    if (e.request === "UseTool") {
      const tool = e.tool as Tool;
      if (!TEAM_TOOLS[this.teams.get(e.employee!)!].includes(tool)) return;
      if (boss && !this.humans.get(boss)?.includes(tool)) return;
    }
    // Forgive an office that has trouble itself, or is alone because both others are cut off.
    const office = e.office!;
    const othersReachable = OFFICES.some((o) => o !== office && this.isCalm(o, e.t));
    if (!this.isCalm(office, e.t) || !othersReachable) return;
    this.flag("R4", e.t, `${e.employee} was turned away in ${office} for no good reason (told: ${e.reason})`, e.traceId);
  }

  /** Call at the end of a run. */
  finish(t: number) {
    this.passTime(t);
  }

  get clean(): boolean {
    return this.violations.length === 0;
  }
}
