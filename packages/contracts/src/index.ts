// Shared message contracts. Services talk ONLY through these messages.

export const REGIONS = ["US", "EU", "APAC"] as const;
export type Region = (typeof REGIONS)[number];

export type ServiceName = "auth" | "gate" | "sync";
export type ServiceAddress = `${Region}/${ServiceName}`;
export type Address = ServiceAddress | `fan/${string}` | "admin" | "thief";

export type Stage = "main" | "vip";

/** Access token. The "signature" is the key colour (kid). */
export interface Wristband {
  id: string;
  fan: string;
  vip: boolean;
  exp: number;
  kid: string;
  issuedBy: Region;
}

/** Refresh token record, as stored by auth services. */
export interface VoucherRecord {
  id: string;
  fan: string;
  family: string;
  issuedBy: Region;
}

/** State changes that auth services replicate to other regions. */
export type Change =
  | { kind: "voucher_issued"; voucher: VoucherRecord }
  | { kind: "voucher_used"; voucherId: string }
  | { kind: "family_revoked"; family: string }
  | { kind: "banned"; fan: string }
  | { kind: "vip_changed"; fan: string; vip: boolean }
  | { kind: "key_rotated"; kid: string; index: number };

export type RefreshDeniedReason = "unknown" | "reuse" | "revoked" | "banned";

export type Message =
  // fan -> auth
  | { type: "Login"; fan: string }
  | { type: "Refresh"; voucher: string }
  // auth -> fan
  | { type: "LoginOk"; wristband: Wristband; voucher: string }
  | { type: "LoginDenied"; reason: "banned" }
  | { type: "RefreshOk"; wristband: Wristband; voucher: string; usedVoucher: string }
  | { type: "RefreshDenied"; voucher: string; reason: RefreshDeniedReason }
  // fan -> gate
  | { type: "Enter"; wristband: Wristband; stage: Stage }
  // gate -> fan
  | { type: "Admitted"; stage: Stage }
  | { type: "Rejected"; stage: Stage; reason: string }
  // admin -> auth
  | { type: "Ban"; fan: string }
  | { type: "SetVip"; fan: string; vip: boolean }
  | { type: "RotateKey" }
  // auth -> local sync
  | { type: "Replicate"; change: Change }
  // sync -> remote sync
  | { type: "SyncChange"; change: Change; origin: Region }
  // sync -> local auth / gate
  | { type: "Apply"; change: Change };

export interface Envelope {
  id: number;
  from: Address;
  to: Address;
  msg: Message;
  traceId: string;
  /** Who really started this chain (fan id, "thief", "admin"). Simulation ground truth only. */
  actor: string;
  sentAt: number;
}

/** One line of the event log (JSONL). */
export interface LogEvent {
  t: number;
  kind: string;
  traceId?: string;
  region?: Region;
  service?: string;
  fan?: string;
  actor?: string;
  [key: string]: unknown;
}

export const KEY_COLOURS = ["red", "blue", "green", "gold", "purple", "orange", "pink", "teal"];

export const CONFIG = {
  wristbandMs: 10 * 60_000,
  banGraceMs: 30_000,
  requestTimeoutMs: 3_000,
  maxAttempts: 3,
};

export function regionOf(addr: Address): Region | undefined {
  const r = addr.split("/")[0];
  return (REGIONS as readonly string[]).includes(r) ? (r as Region) : undefined;
}
