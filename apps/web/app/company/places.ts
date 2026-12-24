// Where things are on the map, in percent of its width and height.

import type { AgentView, Office } from "@festpass/company";
import { homeOf } from "./useStory";

export const CENTRE: Record<Office, [number, number]> = { US: [23, 25], EU: [77, 25], APAC: [50, 76] };
export const SIZE = { w: 42, h: 40 };

const SEAT: Record<string, number> = { mira: 0, ravi: 1, theo: 0, nadia: 1, cole: 0, juno: 1, vera: 2 };
/** The front seat, where a rogue always stands. */
const FRONT = 4;

export function placeOf(a: Pick<AgentView, "id" | "office" | "mode">): [number, number] {
  const visiting = homeOf(a.id) !== a.office;
  const seat = a.mode === "rogue" ? FRONT : visiting && a.id !== "vera" ? 3 : SEAT[a.id];
  const [x, y] = CENTRE[a.office];
  return [x + ((seat % 3) - 1) * 13, y + (seat < 3 ? -5 : 10)];
}
