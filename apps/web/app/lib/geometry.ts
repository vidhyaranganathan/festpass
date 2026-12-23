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
export const VENUE_H = 262;

/** Zones inside a venue, in venue-local coordinates. */
export const ZONE = {
  main: { x: 8, y: 32, w: 98, h: 104 },
  vip: { x: 112, y: 32, w: 58, h: 104 },
  gate: { x: 8, y: 142, w: 162, h: 24 },
  crowd: { x: 8, y: 172, w: 110, h: 82 },
  booth: { x: 124, y: 172, w: 46, h: 82 },
} satisfies Record<string, Rect>;

/** Where fans stand inside a zone (stages keep room for the lineup text). */
export const STAND = {
  main: { x: ZONE.main.x + 2, y: ZONE.main.y + 33, w: ZONE.main.w - 4, h: ZONE.main.h - 46 },
  vip: { x: ZONE.vip.x + 2, y: ZONE.vip.y + 33, w: ZONE.vip.w - 4, h: ZONE.vip.h - 46 },
  crowd: { x: ZONE.crowd.x + 2, y: ZONE.crowd.y + 13, w: ZONE.crowd.w - 4, h: ZONE.crowd.h - 15 },
};

export const GATE_PT: Pt = { x: 89, y: 154 };
export const BOOTH_PT: Pt = { x: 147, y: 206 };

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
  h: 632,
  venue: { EU: { x: 111, y: 8 }, US: { x: 8, y: 362 }, APAC: { x: 214, y: 362 } },
  tower: { EU: { x: 89, y: VENUE_H }, US: { x: 89, y: 0 }, APAC: { x: 89, y: 0 } },
  links: [
    { a: "EU", b: "US", c: { x: 120, y: 292 } },
    { a: "EU", b: "APAC", c: { x: 280, y: 292 } },
    { a: "US", b: "APAC", c: { x: 200, y: 322 } },
  ],
  hq: { x: 200, y: 300 },
};

export const WIDE: MapLayout = {
  id: "wide",
  w: 680,
  h: 572,
  venue: { EU: { x: 251, y: 8 }, US: { x: 20, y: 302 }, APAC: { x: 482, y: 302 } },
  tower: { EU: { x: 89, y: VENUE_H }, US: { x: VENUE_W, y: 154 }, APAC: { x: 0, y: 154 } },
  links: [
    { a: "EU", b: "US", c: { x: 256, y: 330 } },
    { a: "EU", b: "APAC", c: { x: 424, y: 330 } },
    { a: "US", b: "APAC", c: { x: 340, y: 500 } },
  ],
  hq: { x: 340, y: 372 },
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

/** Lay n items out in a neat, centred grid inside a rect. `tight` = had to squeeze. */
export function gridSlots(r: Rect, n: number, sx = 25, sy = 29): { slots: Pt[]; tight: boolean } {
  if (n <= 0) return { slots: [], tight: false };
  let tight = false;
  let cols = Math.max(1, Math.floor(r.w / sx));
  let rows = Math.max(1, Math.floor(r.h / sy));
  if (cols * rows < n) {
    tight = true;
    sy = 23;
    rows = Math.max(1, Math.floor(r.h / sy));
    while (cols * rows < n && sx > 14) {
      sx -= 1;
      cols = Math.floor(r.w / sx);
    }
    while (cols * rows < n) rows++;
  }
  cols = Math.min(n, cols);
  const rowsUsed = Math.ceil(n / cols);
  const gh = rowsUsed * sy;
  const slots: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rowsUsed - 1 ? n - row * cols : cols;
    const col = i % cols;
    const gw = inRow * sx;
    slots.push({
      x: r.x + (r.w - gw) / 2 + col * sx + sx / 2,
      y: r.y + Math.max(0, (r.h - gh) / 2) + row * sy + sy / 2 - 3,
    });
  }
  return { slots, tight };
}
