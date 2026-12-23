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
    case "travel_start":
      return { icon: "🚶", text: `${who} is walking to ${e.to}${e.reason ? ` ${e.reason}` : ""}`, tone: "info" };
    case "fan_arrived": {
      const favs = Array.isArray(e.favourites) ? (e.favourites as string[]).join(", ") : "";
      return { icon: "🎪", text: `${who} arrived in ${r}${favs ? `. Favourites: ${favs}` : ""}`, tone: "info" };
    }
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

/** Fan status sentences come from the engine; only gate reasons get friendlier words. */
export function humanStatus(s: string): string {
  const m = s.match(/^(Turned away at the \w+ gate): (.+)$/);
  if (m) return `${m[1]}: ${REJECT_REASON[m[2]] ?? m[2]}`;
  return s;
}
