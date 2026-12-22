// Auth service: issues wristbands (access tokens) and vouchers (refresh tokens).
// One instance per region. State is in memory: a restart forgets everything.
//
// Built the straightforward way, on purpose. Known weak spots are marked NAIVE.

import {
  CONFIG,
  KEY_COLOURS,
  type Change,
  type Envelope,
  type Region,
  type VoucherRecord,
  type Wristband,
} from "@festpass/contracts";
import type { Service, ServiceCtx } from "@festpass/runtime";

export interface AuthOptions {
  region: Region;
  /** Fans who start with VIP. */
  initialVip: string[];
}

export function createAuth(opts: AuthOptions): Service {
  const vouchers = new Map<string, VoucherRecord>();
  const used = new Set<string>();
  const revokedFamilies = new Set<string>();
  const banned = new Set<string>();
  const vip = new Map<string, boolean>(opts.initialVip.map((f) => [f, true]));
  // NAIVE: key state lives only in memory, so a restart goes back to the first colour.
  let keyIndex = 0;

  const kid = () => KEY_COLOURS[keyIndex % KEY_COLOURS.length];

  function replicate(ctx: ServiceCtx, change: Change) {
    ctx.send(`${opts.region}/sync`, { type: "Replicate", change });
  }

  function issue(ctx: ServiceCtx, fan: string, family: string) {
    const voucher: VoucherRecord = { id: ctx.newId("v"), fan, family, issuedBy: opts.region };
    const wristband: Wristband = {
      id: ctx.newId("w"),
      fan,
      vip: vip.get(fan) ?? false,
      exp: ctx.now() + CONFIG.wristbandMs,
      kid: kid(),
      issuedBy: opts.region,
    };
    vouchers.set(voucher.id, voucher);
    replicate(ctx, { kind: "voucher_issued", voucher });
    return { voucher, wristband };
  }

  function apply(change: Change) {
    switch (change.kind) {
      case "voucher_issued":
        vouchers.set(change.voucher.id, change.voucher);
        break;
      case "voucher_used":
        used.add(change.voucherId);
        break;
      case "family_revoked":
        revokedFamilies.add(change.family);
        break;
      case "banned":
        banned.add(change.fan);
        break;
      case "vip_changed":
        vip.set(change.fan, change.vip);
        break;
      case "key_rotated":
        if (change.index > keyIndex) keyIndex = change.index;
        break;
    }
  }

  return {
    name: "auth",
    inspect: () => ({
      kid: kid(),
      vouchers: vouchers.size,
      used: used.size,
      revokedFamilies: revokedFamilies.size,
      banned: [...banned],
    }),
    handle(env: Envelope, ctx: ServiceCtx) {
      const m = env.msg;
      switch (m.type) {
        case "Login": {
          if (banned.has(m.fan)) {
            ctx.send(env.from, { type: "LoginDenied", reason: "banned" });
            ctx.log("login_denied", { fan: m.fan, reason: "banned" });
            return;
          }
          const { voucher, wristband } = issue(ctx, m.fan, ctx.newId("fam"));
          ctx.send(env.from, { type: "LoginOk", wristband, voucher: voucher.id });
          ctx.log("login_ok", { fan: m.fan, voucherId: voucher.id, family: voucher.family, kid: wristband.kid });
          return;
        }
        case "Refresh": {
          const rec = vouchers.get(m.voucher);
          const deny = (reason: "unknown" | "reuse" | "revoked" | "banned") => {
            ctx.send(env.from, { type: "RefreshDenied", voucher: m.voucher, reason });
            ctx.log("refresh_denied", { fan: rec?.fan, voucherId: m.voucher, reason });
          };
          if (!rec) return deny("unknown");
          if (revokedFamilies.has(rec.family)) return deny("revoked");
          if (banned.has(rec.fan)) return deny("banned");
          if (used.has(rec.id)) {
            // Reuse detection: someone presented a voucher twice. Cancel the whole chain.
            // NAIVE: no grace period, so an honest app retrying after a lost reply looks like a thief.
            revokedFamilies.add(rec.family);
            replicate(ctx, { kind: "family_revoked", family: rec.family });
            ctx.log("reuse_detected", { fan: rec.fan, voucherId: rec.id, family: rec.family });
            return deny("reuse");
          }
          // NAIVE: "used" is checked only against this region's copy.
          // Another region may have accepted the same voucher a moment ago.
          used.add(rec.id);
          replicate(ctx, { kind: "voucher_used", voucherId: rec.id });
          const next = issue(ctx, rec.fan, rec.family);
          ctx.send(env.from, {
            type: "RefreshOk",
            wristband: next.wristband,
            voucher: next.voucher.id,
            usedVoucher: rec.id,
          });
          ctx.log("refresh_ok", { fan: rec.fan, voucherId: rec.id, newVoucherId: next.voucher.id, kid: next.wristband.kid });
          return;
        }
        case "Ban": {
          banned.add(m.fan);
          replicate(ctx, { kind: "banned", fan: m.fan });
          for (const v of vouchers.values()) {
            if (v.fan === m.fan && !revokedFamilies.has(v.family)) {
              revokedFamilies.add(v.family);
              replicate(ctx, { kind: "family_revoked", family: v.family });
            }
          }
          ctx.log("ban_applied", { fan: m.fan });
          // NAIVE: wristbands already issued are not touched. They stay valid until they expire.
          return;
        }
        case "SetVip": {
          vip.set(m.fan, m.vip);
          replicate(ctx, { kind: "vip_changed", fan: m.fan, vip: m.vip });
          ctx.log("vip_applied", { fan: m.fan, vip: m.vip });
          return;
        }
        case "RotateKey": {
          keyIndex += 1;
          replicate(ctx, { kind: "key_rotated", kid: kid(), index: keyIndex });
          ctx.log("key_rotated", { kid: kid(), index: keyIndex });
          return;
        }
        case "Apply":
          apply(m.change);
          return;
        default:
          ctx.log("unexpected_message", { type: m.type });
      }
    },
  };
}
