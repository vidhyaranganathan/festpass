// Referee: reads the event log and blows the whistle when a rule breaks.
// It only sees logs, so the same code can check a real production log later.

import { CONFIG, KEY_COLOURS, type LogEvent } from "@festpass/contracts";

export const RULES = {
  R1: "A banned fan gets into no stage after 30 seconds",
  R2: "Each voucher works only once",
  R3: "The VIP stage never admits a non-VIP",
  R4: "A colour change never turns away a valid wristband",
  R5: "An honest fan is never locked out by their own retry",
} as const;
export type RuleId = keyof typeof RULES;

export interface Violation {
  rule: RuleId;
  t: number;
  message: string;
  traceId?: string;
  fan?: string;
}

export class Referee {
  violations: Violation[] = [];
  counts: Record<RuleId, number> = { R1: 0, R2: 0, R3: 0, R4: 0, R5: 0 };

  // Ground truth, learned from admin and world events
  private bannedAt = new Map<string, number>();
  private vipTruth = new Map<string, boolean>();
  private knownKeys = new Set<string>([KEY_COLOURS[0]]);
  private redeemed = new Map<string, { actor?: string; t: number }>();

  constructor(private onViolation?: (v: Violation) => void) {}

  private flag(v: Violation) {
    this.violations.push(v);
    this.counts[v.rule]++;
    this.onViolation?.(v);
  }

  observe(e: LogEvent): void {
    const fan = e.fan as string | undefined;
    switch (e.kind) {
      case "world_start":
        for (const f of (e.vipFans as string[]) ?? []) this.vipTruth.set(f, true);
        return;
      case "admin_ban":
        if (fan && !this.bannedAt.has(fan)) this.bannedAt.set(fan, e.t);
        return;
      case "admin_vip":
        if (fan) this.vipTruth.set(fan, Boolean(e.vip));
        return;
      case "key_rotated":
        this.knownKeys.add(e.kid as string);
        return;

      case "admitted": {
        const bannedAt = fan ? this.bannedAt.get(fan) : undefined;
        if (bannedAt !== undefined && e.t - bannedAt > CONFIG.banGraceMs) {
          this.flag({
            rule: "R1",
            t: e.t,
            fan,
            traceId: e.traceId,
            message: `${fan} got into ${e.region} ${e.stage} ${Math.round((e.t - bannedAt) / 1000)}s after being banned`,
          });
        }
        if (e.stage === "vip" && fan && !this.vipTruth.get(fan)) {
          this.flag({ rule: "R3", t: e.t, fan, traceId: e.traceId, message: `${fan} got into the ${e.region} VIP stage without VIP` });
        }
        return;
      }

      case "refresh_ok": {
        const id = e.voucherId as string;
        const prev = this.redeemed.get(id);
        if (prev) {
          this.flag({
            rule: "R2",
            t: e.t,
            fan,
            traceId: e.traceId,
            message: `Voucher ${id} worked twice (by ${prev.actor}, then by ${e.actor} in ${e.region})`,
          });
        } else {
          this.redeemed.set(id, { actor: e.actor, t: e.t });
        }
        return;
      }

      case "rejected": {
        if (e.reason !== "unknown key") return;
        const valid = this.knownKeys.has(e.kid as string) && (e.exp as number) > e.t && !(fan && this.bannedAt.has(fan));
        if (valid) {
          this.flag({
            rule: "R4",
            t: e.t,
            fan,
            traceId: e.traceId,
            message: `${e.region} turned away ${fan}'s valid ${e.kid} wristband`,
          });
        }
        return;
      }

      case "reuse_detected": {
        const first = this.redeemed.get(e.voucherId as string);
        const honest = e.actor && e.actor !== "thief" && first?.actor === e.actor;
        if (honest) {
          this.flag({
            rule: "R5",
            t: e.t,
            fan,
            traceId: e.traceId,
            message: `${fan}'s own retry looked like theft, so all their vouchers were cancelled`,
          });
        }
        return;
      }
    }
  }
}
