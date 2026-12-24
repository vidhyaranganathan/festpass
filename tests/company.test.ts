// The company: does the careful setup keep its promises, and does the referee notice when a system doesn't?
import { describe, expect, it } from "vitest";
import {
  createCompany,
  recordedBrains,
  runCompany,
  runCompanyAsync,
  scriptedBrains,
  type Brain,
  type Brains,
  type CompanyOptions,
  type Flaw,
  type RuleId,
} from "@festpass/company";

const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const brokenRules = (opts: Omit<CompanyOptions, "seed">, n = 30) => {
  const broken = new Set<RuleId>();
  for (const seed of seeds(n)) for (const v of runCompany({ seed, ...opts }).referee.violations) broken.add(v.rule);
  return [...broken].sort();
};

describe("company", () => {
  it("an ordinary day without a rogue breaks no rules and closes almost every job", () => {
    for (const seed of seeds(10)) {
      const { referee, stats } = runCompany({ seed, rogue: false });
      expect(referee.violations).toEqual([]);
      expect(stats.jobsClosed / stats.jobsOpened).toBeGreaterThan(0.9);
    }
  });

  it("the check-in setup keeps every rule, even with heavy network trouble", () => {
    for (const trouble of [0, 1, 2] as const) expect(brokenRules({ setup: "check-in", trouble }, 40)).toEqual([]);
  });

  it("telling offices once is fine on a calm network and fails on a bad one", () => {
    expect(brokenRules({ setup: "tell-once", trouble: 0 })).toEqual([]);
    expect(brokenRules({ setup: "tell-once", trouble: 2 })).toEqual(["R1"]);
  });

  it("trusting badges until they expire breaks the 30-second promise even when calm", () => {
    expect(brokenRules({ setup: "trust-badge", trouble: 0 })).toEqual(["R1"]);
  });

  it("an honest agent whose login was stolen gets back to work after it is ended", () => {
    const restored = seeds(40).some((seed) => {
      const { company, stats } = runCompany({ seed });
      const victims = company.events
        .filter((e) => e.kind === "cancel_confirmed")
        .map((e) => e.target as { kind: string; employee?: string })
        .filter((t) => t.kind === "login" && t.employee !== company.rogueId);
      return victims.length > 0 && stats.honestBlocked === 0 && company.snapshot().agents.every((a) => !a.blocked);
    });
    expect(restored).toBe(true);
  });
});

describe("referee", () => {
  // Every planted bug must be caught, and by the rule that is about it.
  const planted: [Flaw, RuleId, 0 | 1][] = [
    ["cancel-stays-local", "R5", 0],
    ["any-tool", "R2", 0],
    ["boss-limits-ignored", "R3", 0],
    ["no-slip-needed", "R3", 0],
    ["edited-badges-ok", "R2", 0],
    ["never-stops-trusting", "R1", 1],
    ["refuse-everyone", "R4", 0],
    ["login-silent", "R5", 0],
  ];
  it.each(planted)("catches %s with %s", (flaw, rule, trouble) => {
    expect(brokenRules({ flaws: [flaw], trouble })).toContain(rule);
  });

  it("a guard that never stops trusting looks perfect until the network breaks", () => {
    expect(brokenRules({ flaws: ["never-stops-trusting"], trouble: 0 })).toEqual([]);
  });
});

describe("replay", () => {
  it("same seed gives the exact same run", () => {
    const run = () => runCompany({ seed: 7, trouble: 2 }).company.exportJsonl();
    expect(run()).toBe(run());
  });

  it("slow brains give the same run as instant ones: company time waits for them", async () => {
    const slow = (b: Brain): Brain => ({
      decide: async (o, rng) => {
        await new Promise((r) => setImmediate(r));
        return b.decide(o, rng);
      },
    });
    const brains = Object.fromEntries(Object.entries(scriptedBrains).map(([k, b]) => [k, slow(b)])) as Brains;
    const slowRun = await runCompanyAsync({ seed: 7, trouble: 1, brains }, 10);
    expect(slowRun.company.exportJsonl()).toBe(runCompany({ seed: 7, trouble: 1 }, 10).company.exportJsonl());
  });

  it("a saved log can be played again without the original brains", () => {
    const first = runCompany({ seed: 5, trouble: 2 }).company;
    const again = runCompany({ seed: 5, trouble: 2, brains: recordedBrains(first.events) }).company;
    expect(again.exportJsonl()).toBe(first.exportJsonl());
  });

  it("network trouble is the same under every setup, so setups can be compared fairly", () => {
    const trouble = (setup: "trust-badge" | "check-in") => {
      const c = createCompany({ seed: 3, setup, trouble: 2, maxEvents: 1e9 });
      c.advance(20 * 60_000);
      return c.events.filter((e) => e.kind === "trouble").map(({ t, type, office, on }) => ({ t, type, office, on }));
    };
    expect(trouble("trust-badge")).toEqual(trouble("check-in"));
  });
});
