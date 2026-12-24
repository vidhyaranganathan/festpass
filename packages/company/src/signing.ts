// A small keyed checksum, standing in for a real signature such as a signed JWT.
// It is NOT secure. It only has to stop agents in this simulation, who never see the key,
// from editing a badge without the guard noticing.

import type { Badge, Login, Slip } from "./contracts";

const KEY = "company-signing-key";

function checksum(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (const ch of KEY + text + KEY) {
    a = Math.imul(a ^ ch.charCodeAt(0), 0x01000193);
    b = Math.imul(b ^ a, 0x85ebca6b);
    b ^= b >>> 13;
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

export const signLogin = (l: Omit<Login, "sig">) => checksum(JSON.stringify(["login", l.id, l.employee]));
export const signBadge = (b: Omit<Badge, "sig">) =>
  checksum(JSON.stringify(["badge", b.id, b.loginId, b.employee, b.tools, b.actingFor ?? null, b.exp]));
export const signSlip = (s: Omit<Slip, "sig">) => checksum(JSON.stringify(["slip", s.human, s.team, s.exp]));
