import type { Region } from "@festpass/world";

export const REGION_FLAG: Record<Region, string> = { US: "🇺🇸", EU: "🇪🇺", APAC: "🌏" };

/** Booth key colours, drawn the same everywhere. */
export const KEY_HEX: Record<string, string> = {
  red: "#ff5a6e",
  blue: "#4d9dff",
  green: "#3fdc8a",
  gold: "#ffcc33",
  purple: "#b37bff",
  orange: "#ff9a3c",
  pink: "#ff79c6",
  teal: "#2fe0cf",
};

export const keyHex = (kid?: string) => (kid ? KEY_HEX[kid] ?? "#9aa6ae" : "#5b666d");

/** One palette for everything that moves on the map. */
export type DotKind = "req" | "enter" | "sync" | "ok" | "deny" | "admin";

export const DOT_HEX: Record<DotKind, string> = {
  req: "#ffb020",
  enter: "#38bdf8",
  sync: "#e2e8f0",
  ok: "#34d399",
  deny: "#ff4d6d",
  admin: "#f472b6",
};

export const LEGEND: { kind: DotKind | "lost"; label: string }[] = [
  { kind: "req", label: "Log in / swap" },
  { kind: "enter", label: "Enter" },
  { kind: "sync", label: "Sync" },
  { kind: "ok", label: "OK" },
  { kind: "deny", label: "Denied" },
  { kind: "admin", label: "Organizer" },
  { kind: "lost", label: "Lost" },
];

export function dotKind(type: string): DotKind {
  switch (type) {
    case "Login":
    case "Refresh":
      return "req";
    case "Enter":
      return "enter";
    case "LoginOk":
    case "RefreshOk":
    case "Admitted":
      return "ok";
    case "LoginDenied":
    case "RefreshDenied":
    case "Rejected":
      return "deny";
    case "Ban":
    case "SetVip":
    case "RotateKey":
      return "admin";
    default:
      return "sync";
  }
}

export function fmtClock(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function fmtStamp(ms: number) {
  const tenths = Math.floor(ms / 100);
  const s = tenths / 10;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
}
