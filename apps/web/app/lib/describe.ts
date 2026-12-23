// Turns raw log events into plain sentences for people.

import type { LogEvent, Region } from "@festpass/world";

export type Tone = "good" | "bad" | "info" | "chaos";

export interface Described {
  icon: string;
  text: string;
  tone: Tone;
}

export interface DescribeCtx {
  name: (fanId?: unknown) => string;
  /** Which of two regions is cut off right now, if any. */
  cutOf: (a: Region, b: Region) => Region | undefined;
}

const STAGE = (s: unknown) => (s === "vip" ? "VIP" : "Main");

export const REJECT_REASON: Record<string, string> = {
  "unknown key": "unknown key colour",
  expired: "wristband expired",
  "not VIP": "not VIP",
};

export const VOUCHER_REASON: Record<string, string> = {
  unknown: "voucher not known here",
  reuse: "voucher already used",
  revoked: "voucher cancelled",
  banned: "banned",
};

const regionOf = (addr: unknown) => String(addr ?? "").split("/")[0] as Region;

export function describe(e: LogEvent, c: DescribeCtx): Described | null {
  const who = c.name(e.fan);
  const r = e.region;
  const thief = e.actor === "thief";
  switch (e.kind) {
    case "world_start":
      return { icon: "🎪", text: `The festival opened (seed ${e.seed})`, tone: "info" };
    case "player_joined":
      return { icon: "👋", text: `${who} joined the festival in ${r}`, tone: "info" };
    case "travel":
      return { icon: "🚶", text: `${who} walked from ${e.from} to ${e.to}`, tone: "info" };
    case "login_ok":
      return { icon: "🎟️", text: `${who} logged in at the ${r} booth`, tone: "good" };
    case "login_denied":
      return { icon: "⛔", text: `${who} was refused at the ${r} booth: banned`, tone: "bad" };
    case "refresh_ok":
      return thief
        ? { icon: "🦹", text: `The thief swapped ${who}'s stolen voucher in ${r}`, tone: "bad" }
        : { icon: "🔁", text: `${who} swapped a voucher in ${r}`, tone: "good" };
    case "refresh_denied": {
      const why = VOUCHER_REASON[String(e.reason)] ?? String(e.reason);
      return thief
        ? { icon: "🛡️", text: `The thief was refused at the ${r} booth: ${why}`, tone: "good" }
        : { icon: "⛔", text: `${who}'s voucher was refused in ${r}: ${why}`, tone: "bad" };
    }
    case "reuse_detected":
      return { icon: "🚨", text: `${r} booth saw ${who}'s voucher used twice and cancelled the whole chain`, tone: "bad" };
    case "ban_applied":
      return { icon: "🚫", text: `${who} was banned at the ${r} booth`, tone: "chaos" };
    case "vip_applied":
      return e.vip
        ? { icon: "⭐", text: `${who} was made VIP at the ${r} booth`, tone: "chaos" }
        : { icon: "⭐", text: `${who} lost VIP at the ${r} booth`, tone: "chaos" };
    case "key_rotated":
      return { icon: "🎨", text: `${r} booth changed colour to ${e.kid}`, tone: "chaos" };
    case "gate_keys_updated":
      return { icon: "🚪", text: `${r} gate now accepts ${(e.keys as string[]).join(", ")}`, tone: "info" };
    case "admitted":
      return thief
        ? { icon: "🦹", text: `The thief got into the ${r} ${STAGE(e.stage)} stage on ${who}'s wristband`, tone: "bad" }
        : { icon: "🎶", text: `${who} got into the ${r} ${STAGE(e.stage)} stage`, tone: "good" };
    case "rejected": {
      const why = REJECT_REASON[String(e.reason)] ?? String(e.reason);
      return thief
        ? { icon: "🛡️", text: `The thief was turned away at ${r} ${STAGE(e.stage)}: ${why}`, tone: "good" }
        : { icon: "✋", text: `${who} was turned away at ${r} ${STAGE(e.stage)}: ${why}`, tone: "bad" };
    }
    case "msg_dropped": {
      const to = String(e.to);
      if (e.reason === "festival wifi") {
        return to.startsWith("fan/")
          ? { icon: "📵", text: `A reply to ${c.name(to.slice(4))} was lost (bad Wi-Fi)`, tone: "bad" }
          : { icon: "📵", text: `A reply was lost (bad Wi-Fi)`, tone: "bad" };
      }
      const a = e.from === "admin" ? "US" : regionOf(e.from);
      const b = regionOf(to);
      const cut = c.cutOf(a, b);
      const tail = cut ? ` (${cut} is cut off)` : " (cut off)";
      if (e.from === "admin") return { icon: "✂️", text: `An order for the ${b} booth was lost${tail}`, tone: "bad" };
      return { icon: "✂️", text: `A sync from ${a} to ${b} was lost${tail}`, tone: "bad" };
    }
    case "fan_retry":
      return { icon: "⏳", text: `${who} heard nothing back and asked again`, tone: "info" };
    case "fan_gave_up":
      return { icon: "😩", text: `${who} gave up waiting for a reply`, tone: "bad" };
    case "chaos_lag":
      return Number(e.ms) > 0
        ? { icon: "🐢", text: `${r} is lagging (+${e.ms} ms)`, tone: "chaos" }
        : { icon: "🐇", text: `${r} is fast again`, tone: "chaos" };
    case "chaos_cut":
      return { icon: "✂️", text: `${r} was cut off`, tone: "chaos" };
    case "chaos_reconnect":
      return { icon: "🔌", text: `${r} reconnected`, tone: "chaos" };
    case "chaos_restart":
      return { icon: "🔄", text: `${r} restarted and forgot everything it knew`, tone: "chaos" };
    case "chaos_wifi":
      return Number(e.p) > 0
        ? { icon: "📵", text: `Festival Wi-Fi went bad`, tone: "chaos" }
        : { icon: "📶", text: `Festival Wi-Fi is good again`, tone: "chaos" };
    case "admin_ban":
      return { icon: "📣", text: `Organizer asked the ${r} booth to ban ${who}`, tone: "chaos" };
    case "admin_vip":
      return {
        icon: "📣",
        text: e.vip ? `Organizer asked the ${r} booth to make ${who} VIP` : `Organizer asked the ${r} booth to remove ${who}'s VIP`,
        tone: "chaos",
      };
    case "admin_rotate":
      return { icon: "📣", text: `Organizer asked the ${r} booth to change colour`, tone: "chaos" };
    case "thief_armed":
      return { icon: "🦹", text: `A thief is now following ${who}`, tone: "chaos" };
    case "thief_strike":
      return { icon: "🦹", text: `The thief copied ${who}'s voucher and ran to ${r}`, tone: "bad" };
    case "thief_success":
      return { icon: "🦹", text: `The thief got a wristband with ${who}'s voucher`, tone: "bad" };
    case "thief_foiled":
      return {
        icon: "🛡️",
        text: `The thief was stopped: ${VOUCHER_REASON[String(e.reason)] ?? e.reason}`,
        tone: "good",
      };
    default:
      return null;
  }
}

/** Fan status strings from the engine, as sentences. */
export function humanStatus(s: string): string {
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^dancing at (\w+) (main|vip)$/))) return `Dancing at the ${m[1]} ${STAGE(m[2])} stage`;
  if ((m = s.match(/^entering (main|vip)$/))) return `Heading into the ${STAGE(m[1])} stage`;
  if ((m = s.match(/^retrying (\w+)$/))) {
    const what = m[1] === "Login" ? "log in" : m[1] === "Refresh" ? "swap" : "get in";
    return `No reply yet, trying to ${what} again`;
  }
  if ((m = s.match(/^turned away: (.+)$/))) return `Turned away at the gate: ${REJECT_REASON[m[1]] ?? m[1]}`;
  if ((m = s.match(/^arrived in (\w+)$/))) return `Just arrived in ${m[1]}`;
  if (s.startsWith("banned (")) return "Refused at the booth: banned";
  const map: Record<string, string> = {
    arriving: "Arriving at the festival",
    "just arrived": "Just arrived. Log in at the booth",
    "logging in": "Logging in at the booth",
    "swapping voucher": "Swapping a voucher at the booth",
    "gave up waiting": "Gave up waiting for a reply",
    "no wristband": "Has no wristband",
    partying: "Partying in the crowd",
    "locked out, logging in again": "Locked out, will log in again",
    banned: "Banned",
    "voucher unknown here": "Voucher not recognised here",
  };
  return map[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
}
