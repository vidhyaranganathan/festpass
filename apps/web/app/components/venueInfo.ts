import type { Region, Snapshot } from "@festpass/world";

export interface VenueInfo {
  region: Region;
  lagMs: number;
  cut: boolean;
  restarts: number;
  kid: string;
  vouchers: number;
  used: number;
  banned: string[];
  keys: string[];
  sent: number;
  received: number;
}

/** A typed view of one region in the snapshot. */
export function venueInfo(snap: Snapshot | null, region: Region): VenueInfo | undefined {
  const r = snap?.regions.find((x) => x.name === region);
  if (!r) return undefined;
  const auth = r.auth as { kid?: string; vouchers?: number; used?: number; banned?: string[] };
  const gate = r.gate as { keys?: string[] };
  const sync = r.sync as { sent?: number; received?: number };
  return {
    region,
    lagMs: r.lagMs,
    cut: r.cut,
    restarts: r.restarts,
    kid: auth.kid ?? "red",
    vouchers: auth.vouchers ?? 0,
    used: auth.used ?? 0,
    banned: auth.banned ?? [],
    keys: gate.keys ?? [],
    sent: sync.sent ?? 0,
    received: sync.received ?? 0,
  };
}
