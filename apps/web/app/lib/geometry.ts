// Map geometry. Every venue uses the same local layout; only where the venues
// sit (and where their sync towers are) changes between phone and desktop.

import type { Region } from "@festpass/world";

export interface Pt {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const VENUE_W = 178;
export const VENUE_H = 226;

/** Zones inside a venue, in venue-local coordinates. */
export const ZONE = {
  main: { x: 8, y: 36, w: 98, h: 68 },
  vip: { x: 112, y: 36, w: 58, h: 68 },
  gate: { x: 8, y: 110, w: 162, h: 24 },
  crowd: { x: 8, y: 140, w: 110, h: 78 },
  booth: { x: 124, y: 140, w: 46, h: 78 },
} satisfies Record<string, Rect>;

/** Where fans stand inside a zone (below the zone label). */
const LABEL_H = 13;
export const STAND = {
  main: inset(ZONE.main),
  vip: inset(ZONE.vip),
  crowd: inset(ZONE.crowd),
};
function inset(r: Rect): Rect {
  return { x: r.x + 2, y: r.y + LABEL_H, w: r.w - 4, h: r.h - LABEL_H - 2 };
}

export const GATE_PT: Pt = { x: 89, y: 122 };
export const BOOTH_PT: Pt = { x: 147, y: 174 };

export interface MapLayout {
  id: "phone" | "wide";
  w: number;
  h: number;
  venue: Record<Region, Pt>;
  /** Sync tower, venue-local. */
  tower: Record<Region, Pt>;
  links: { a: Region; b: Region; c: Pt }[];
  hq: Pt;
}

export const PHONE: MapLayout = {
  id: "phone",
  w: 400,
  h: 576,
  venue: { EU: { x: 111, y: 8 }, US: { x: 8, y: 342 }, APAC: { x: 214, y: 342 } },
  tower: { EU: { x: 89, y: VENUE_H }, US: { x: 89, y: 0 }, APAC: { x: 89, y: 0 } },
  links: [
    { a: "EU", b: "US", c: { x: 120, y: 256 } },
    { a: "EU", b: "APAC", c: { x: 280, y: 256 } },
    { a: "US", b: "APAC", c: { x: 200, y: 286 } },
  ],
  hq: { x: 200, y: 266 },
};

export const WIDE: MapLayout = {
  id: "wide",
  w: 640,
  h: 500,
  venue: { EU: { x: 231, y: 8 }, US: { x: 16, y: 266 }, APAC: { x: 446, y: 266 } },
  tower: { EU: { x: 89, y: VENUE_H }, US: { x: VENUE_W, y: 122 }, APAC: { x: 0, y: 122 } },
  links: [
    { a: "EU", b: "US", c: { x: 236, y: 290 } },
    { a: "EU", b: "APAC", c: { x: 404, y: 290 } },
    { a: "US", b: "APAC", c: { x: 320, y: 432 } },
  ],
  hq: { x: 320, y: 322 },
};

export function venuePt(L: MapLayout, r: Region, local: Pt): Pt {
  return { x: L.venue[r].x + local.x, y: L.venue[r].y + local.y };
}

export function towerPt(L: MapLayout, r: Region): Pt {
  return venuePt(L, r, L.tower[r]);
}

export function linkFor(L: MapLayout, a: Region, b: Region) {
  return L.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
}

export function quad(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** A gentle bend for short in-venue hops, so they read as travel, not lines. */
export function bendCtrl(a: Pt, b: Pt, amount = 0.18): Pt {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  return { x: mx - (b.y - a.y) * amount, y: my + (b.x - a.x) * amount };
}

/** Lay n items out in a neat, centred grid inside a rect. */
export function gridSlots(r: Rect, n: number, pref = 25, min = 15): Pt[] {
  if (n <= 0) return [];
  let s = pref;
  while (s > min && Math.floor(r.w / s) * Math.floor(r.h / s) < n) s -= 1;
  const cols = Math.max(1, Math.min(n, Math.floor(r.w / s)));
  const rows = Math.ceil(n / cols);
  const gh = rows * s;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const col = i % cols;
    const gw = inRow * s;
    out.push({
      x: r.x + (r.w - gw) / 2 + col * s + s / 2,
      y: r.y + (r.h - gh) / 2 + row * s + s / 2,
    });
  }
  return out;
}
