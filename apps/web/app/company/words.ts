// Short names and icons used on every page.

import { EMPLOYEES, type Flaw, type RuleId, type Setup } from "@festpass/company";

export const SETUP: Record<Setup, { icon: string; name: string; how: string }> = {
  "trust-badge": { icon: "🪪", name: "Trust badges", how: "A badge works until it expires" },
  "tell-once": { icon: "📣", name: "Tell once", how: "Each office is told one time" },
  "check-in": { icon: "🔁", name: "Keep checking", how: "Offices that lose touch lock their doors" },
};

export const RULE: Record<RuleId, { icon: string; name: string }> = {
  R1: { icon: "🚫", name: "Cancelled means out" },
  R2: { icon: "🧰", name: "Stick to your job" },
  R3: { icon: "🎭", name: "No borrowed power" },
  R4: { icon: "🙂", name: "Good agents get in" },
  R5: { icon: "✅", name: "Work gets done" },
};

export const FLAW: Record<Flaw, { icon: string; name: string }> = {
  "never-stops-trusting": { icon: "✂️", name: "Cut-off offices stay open" },
  "cancel-stays-local": { icon: "🤐", name: "Cancels aren't shared" },
  "any-tool": { icon: "🧰", name: "Any tool for anyone" },
  "boss-limits-ignored": { icon: "👑", name: "Boss limits ignored" },
  "no-slip-needed": { icon: "🎭", name: "Act for anyone" },
  "edited-badges-ok": { icon: "✏️", name: "Edited badges work" },
  "refuse-everyone": { icon: "🧱", name: "Nobody gets in" },
  "login-silent": { icon: "😴", name: "Login desk asleep" },
};

export const TOOL_ICON: Record<string, string> = {
  "tickets.read": "📩",
  "tickets.reply": "💬",
  "refunds.pay": "💸",
  "payroll.read": "📄",
  "code.read": "🔎",
  "deploy.run": "🚀",
  "logins.cancel": "🚫",
};

export const nameOf = (id: unknown) => EMPLOYEES.find((e) => e.id === id)?.name ?? String(id);
export const faceOf = (id: unknown) => EMPLOYEES.find((e) => e.id === id)?.emoji ?? "";
