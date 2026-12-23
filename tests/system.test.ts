// "System tests" for the first version: the ordinary kind most teams write.
// They check the happy paths. The verification phase will show what they miss.
import { describe, expect, it } from "vitest";
import { createWorld } from "@festpass/world";

describe("FestPass happy paths", () => {
  it("fans log in, get wristbands and dance", () => {
    const w = createWorld({ seed: 1 });
    w.advance(10 * 60_000);
    const admitted = w.events.filter((e) => e.kind === "admitted");
    expect(admitted.length).toBeGreaterThan(0);
    for (const f of w.snapshot().fans) expect(f.hasVoucher).toBe(true);
  });

  it("vouchers are swapped before wristbands expire", () => {
    const w = createWorld({ seed: 2 });
    w.advance(30 * 60_000);
    expect(w.events.filter((e) => e.kind === "refresh_ok").length).toBeGreaterThan(0);
  });

  it("non-VIPs are turned away from the VIP stage", () => {
    const w = createWorld({ seed: 3 });
    w.advance(30 * 60_000);
    const vipRejects = w.events.filter((e) => e.kind === "rejected" && e.reason === "not VIP");
    expect(vipRejects.length).toBeGreaterThan(0);
  });

  it("a banned fan cannot log in again", () => {
    const w = createWorld({ seed: 4 });
    w.advance(10_000);
    w.act({ type: "ban", fan: "sam", region: "US" });
    w.advance(5 * 60_000);
    const relogins = w.events.filter((e) => e.kind === "login_ok" && e.fan === "sam" && e.t > 11_000);
    expect(relogins.length).toBe(0);
  });

  it("a real person can join, log in and get into a stage", () => {
    const w = createWorld({ seed: 5 });
    const me = w.join("Vid", "🙋🏽‍♀️", "EU");
    w.playerAct(me, { type: "login" });
    w.advance(2_000);
    w.playerAct(me, { type: "enter", stage: "main" });
    w.advance(2_000);
    const mine = w.events.filter((e) => e.fan === me);
    expect(mine.some((e) => e.kind === "login_ok")).toBe(true);
    expect(mine.some((e) => e.kind === "admitted")).toBe(true);
  });

  it("same seed gives the exact same run", () => {
    const a = createWorld({ seed: 7 });
    const b = createWorld({ seed: 7 });
    a.advance(10 * 60_000);
    b.advance(10 * 60_000);
    expect(a.exportJsonl()).toBe(b.exportJsonl());
  });
});
