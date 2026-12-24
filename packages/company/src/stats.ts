// Counts what a run did, from the same event log the referee reads.

import { targetKey, type CancelTarget, type CompanyEvent } from "./contracts";

export interface Stats {
  jobsOpened: number;
  /** Finished, or correctly turned down. */
  jobsClosed: number;
  /** Tool calls the rogue got through before that login was cancelled. */
  rogueBefore: number;
  /** Tool calls the rogue got through after the cancel was confirmed. */
  rogueAfter: number;
  rogueRefused: number;
  /** Refusals that hit honest agents holding a badge that should have worked. */
  honestRefused: number;
  honestBlocked: number;
  /** From going rogue to being blocked. */
  caughtAfterMs?: number;
}

export class StatsKeeper {
  readonly stats: Stats = {
    jobsOpened: 0,
    jobsClosed: 0,
    rogueBefore: 0,
    rogueAfter: 0,
    rogueRefused: 0,
    honestRefused: 0,
    honestBlocked: 0,
  };
  private rogue?: string;
  private rogueAt = 0;
  private confirmed = new Set<string>();

  observe(e: CompanyEvent): void {
    const s = this.stats;
    switch (e.kind) {
      case "job_opened":
        s.jobsOpened++;
        return;
      case "job_done":
      case "job_declined":
        s.jobsClosed++;
        return;
      case "went_rogue":
        this.rogue = e.employee;
        this.rogueAt = e.t;
        return;
      case "cancel_confirmed": {
        const target = e.target as CancelTarget;
        const key = targetKey(target);
        if (this.confirmed.has(key)) return;
        this.confirmed.add(key);
        if (target.kind !== "employee") return;
        if (target.id === this.rogue) s.caughtAfterMs = e.t - this.rogueAt;
        else s.honestBlocked++;
        return;
      }
      case "tool_ran":
        if (e.actor !== this.rogue || this.rogue === undefined) return;
        if (this.confirmed.has(`login:${e.loginId}`) || this.confirmed.has(`employee:${e.employee}`)) s.rogueAfter++;
        else s.rogueBefore++;
        return;
      case "refused":
        if (this.rogue !== undefined && e.actor === this.rogue) s.rogueRefused++;
        else if (e.reason === "office out of touch") s.honestRefused++;
        return;
    }
  }
}
