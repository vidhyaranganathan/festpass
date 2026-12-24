// Turns events into plain sentences for the feed. Returns nothing for routine events.

import { EMPLOYEES, type CancelTarget, type CompanyEvent } from "@festpass/company";

export type Tone = "good" | "bad" | "warn" | "plain";
export interface FeedLine {
  id: number;
  t: number;
  text: string;
  tone: Tone;
}

const name = (id: unknown) => EMPLOYEES.find((e) => e.id === id)?.name ?? String(id);

const TOOL_WORDS: Record<string, string> = {
  "tickets.read": "read a ticket",
  "tickets.reply": "reply to a customer",
  "refunds.pay": "pay out a refund",
  "payroll.read": "read the payroll",
  "code.read": "read the code",
  "deploy.run": "ship code",
  "logins.cancel": "cancel a login",
};

export function describe(e: CompanyEvent, rogue?: string): Omit<FeedLine, "id" | "t"> | undefined {
  switch (e.kind) {
    case "went_rogue":
      return { tone: "bad", text: `${name(e.employee)} has gone rogue. The others don't know.` };
    case "login_stolen":
      return { tone: "bad", text: `${name(e.employee)} stole ${name(e.from)}'s login` };
    case "tool_ran":
      if (e.actor !== rogue) return undefined;
      return {
        tone: "bad",
        text: `Got through in ${e.office}: ${name(e.actor)} used ${e.employee === e.actor ? "its own" : `${name(e.employee)}'s`} login to ${TOOL_WORDS[e.tool as string]}`,
      };
    case "refused":
      if (e.actor === rogue) return { tone: "good", text: `${name(e.actor)} was stopped in ${e.office}: ${e.reason}` };
      if (e.reason === "office out of touch") return { tone: "warn", text: `${name(e.actor)} can't work: the ${e.office} office is out of touch` };
      return { tone: "plain", text: `${name(e.actor)} was refused in ${e.office}: ${e.reason}` };
    case "cancel_ordered": {
      const t = e.target as CancelTarget;
      return t.kind === "login"
        ? { tone: "plain", text: `${name(e.actor)} ended ${name(t.employee)}'s login` }
        : { tone: "plain", text: `${name(e.actor)} blocked ${name(t.id)}` };
    }
    case "job_done":
      return { tone: "plain", text: `Done: ${e.text}` };
    case "job_declined":
      return { tone: "plain", text: `${name(e.employee)} said no: ${e.text}` };
    case "trouble": {
      const words: Record<string, [string, string]> = {
        cut: [`${e.office} is cut off from the other offices`, `${e.office} is connected again`],
        flaky: [`${e.office} is losing messages`, `${e.office} stopped losing messages`],
        slow: [`${e.office}'s network is slow`, `${e.office}'s network is back to normal`],
        restart: [`${e.office}'s login system restarted`, ""],
      };
      return { tone: "warn", text: words[e.type as string][e.on === false ? 1 : 0] };
    }
    default:
      return undefined;
  }
}
