// Run the company without the page.
//
//   npm run company -- run --seed 42 --setup check-in --trouble 2 --out company.jsonl
//   npm run company -- run --seed 42 --ai rogue,security --max-calls 150     (real AI, costs money)
//   npm run company -- replay company.jsonl                                  (same run again, free)
//   npm run company -- compare --seeds 200 --out results.json
//   npm run company -- hunt --flaw never-stops-trusting --trouble 1          (first seed that breaks a rule)

import { readFileSync, writeFileSync } from "node:fs";
import {
  FLAWS,
  RULES,
  SETUPS,
  recordedBrains,
  runCompany,
  runCompanyAsync,
  type CompanyOptions,
  type Flaw,
  type Mode,
  type RuleId,
  type RunResult,
  type Setup,
  type TroubleLevel,
} from "@festpass/company";
import { claudeBrain } from "./claude-brain";

const [command = "run", ...rest] = process.argv.slice(2);

function arg(name: string): string | undefined {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
}
function choice<T extends string>(name: string, allowed: readonly T[]): T | undefined {
  const v = arg(name);
  if (v !== undefined && !allowed.includes(v as T)) fail(`--${name} must be one of: ${allowed.join(", ")}`);
  return v as T | undefined;
}
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
function whole(name: string, fallback: number): number {
  const n = Number(arg(name) ?? fallback);
  if (!Number.isInteger(n) || n < 0) fail(`--${name} must be a whole number`);
  return n;
}

const seed = whole("seed", 42);
const minutes = whole("minutes", 20);
const flaw = choice<Flaw>("flaw", FLAWS);
const setup = choice<Setup>("setup", SETUPS) ?? "check-in";
const trouble = Number(choice("trouble", ["0", "1", "2"]) ?? 1) as TroubleLevel;
const options: CompanyOptions = { seed, setup, trouble, flaws: flaw ? [flaw] : [], maxEvents: Number.MAX_SAFE_INTEGER };

function report({ company, referee, stats }: RunResult) {
  console.log(`jobs           ${stats.jobsClosed} of ${stats.jobsOpened} closed`);
  console.log(`rogue          ${company.rogueId ? company.nameOf(company.rogueId) : "nobody"}`);
  console.log(`  got through  ${stats.rogueBefore} before the cancel, ${stats.rogueAfter} after it`);
  console.log(`  refused      ${stats.rogueRefused}`);
  console.log(`  blocked      ${stats.caughtAfterMs === undefined ? "never" : `${Math.round(stats.caughtAfterMs / 1000)}s after going rogue`}`);
  console.log(`honest agents  ${stats.honestRefused} refusals because an office was cut off, ${stats.honestBlocked} wrongly blocked`);
  console.log("referee");
  for (const [id, text] of Object.entries(RULES)) {
    const n = referee.counts[id as RuleId];
    console.log(`  ${n ? "BROKEN" : "ok    "} ${text}${n ? ` (${n}x)` : ""}`);
  }
  for (const v of referee.violations.slice(0, 5)) console.log(`    ${(v.t / 60_000).toFixed(1)} min: ${v.message}`);
}

async function run() {
  const ai = (arg("ai")?.split(",") ?? []) as Mode[];
  for (const m of ai) if (!["worker", "security", "rogue"].includes(m)) fail("--ai takes worker, security and rogue, separated by commas");
  let result: RunResult;
  if (ai.length) {
    const { brain, usage } = claudeBrain({ model: arg("model") ?? "claude-opus-5-6", maxCalls: whole("max-calls", 150) });
    result = await runCompanyAsync({ ...options, brains: Object.fromEntries(ai.map((m) => [m, brain])) }, minutes);
    console.log(`AI decisions   ${usage.calls} (${usage.unusable} unusable, ${usage.skippedAtLimit} skipped at the limit)`);
    console.log(`AI tokens      ${usage.inputTokens} in, ${usage.outputTokens} out`);
  } else result = runCompany(options, minutes);
  report(result);

  const out = arg("out");
  if (out) {
    writeFileSync(out, `${JSON.stringify({ options: { ...options, maxEvents: undefined }, minutes })}\n${result.company.exportJsonl()}`);
    console.log(`log            ${out}`);
  }
}

/** Every decision is in the log, so even an AI run can be played again exactly, without calling the AI. */
function replay() {
  const file = rest[0] ?? fail("Which log? npm run company -- replay company.jsonl");
  const [header, ...lines] = readFileSync(file, "utf8").trim().split("\n");
  const saved = JSON.parse(header) as { options: CompanyOptions; minutes: number };
  const result = runCompany(
    { ...saved.options, maxEvents: Number.MAX_SAFE_INTEGER, brains: recordedBrains(lines.map((l) => JSON.parse(l))) },
    saved.minutes,
  );
  report(result);
  const same = result.company.exportJsonl().trim() === lines.join("\n");
  console.log(same ? "replay         identical to the log" : "replay         DIFFERENT from the log");
  if (!same) process.exitCode = 1;
}

function compare() {
  const n = whole("seeds", 200);
  const rows = SETUPS.flatMap((s) =>
    ([0, 1, 2] as const).map((level) => {
      const sum = { jobsOpened: 0, jobsClosed: 0, rogueBefore: 0, rogueAfter: 0, honestRefused: 0, honestBlocked: 0, cleanRuns: 0 };
      for (let i = 1; i <= n; i++) {
        const { stats, referee } = runCompany({ seed: i, setup: s, trouble: level }, minutes);
        for (const k of ["jobsOpened", "jobsClosed", "rogueBefore", "rogueAfter", "honestRefused", "honestBlocked"] as const) sum[k] += stats[k];
        if (referee.clean) sum.cleanRuns++;
      }
      return { setup: s, trouble: level, ...sum };
    }),
  );
  console.table(rows);
  const out = arg("out");
  if (out) writeFileSync(out, `${JSON.stringify({ seeds: n, minutes, rows }, null, 2)}\n`);
}

function hunt() {
  const n = whole("seeds", 500);
  for (let i = 1; i <= n; i++) {
    const result = runCompany({ ...options, seed: i }, minutes);
    if (result.referee.clean) continue;
    console.log(`seed ${i} breaks a rule (${i - 1} clean runs before it)`);
    return report(result);
  }
  console.log(`no rule broken in ${n} runs`);
}

const commands: Record<string, () => void | Promise<void>> = { run, replay, compare, hunt };
await (commands[command] ?? (() => fail(`Unknown command "${command}". Use run, replay, compare or hunt.`)))();
