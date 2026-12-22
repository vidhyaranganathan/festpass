// Headless run: npm run sim -- --seed 42 --minutes 30 --chaos 1 --out events.jsonl
import { writeFileSync } from "node:fs";
import { createWorld, scheduleChaos, RULES, type RuleId } from "@festpass/world";

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const seed = Number(arg("seed", "42"));
const minutes = Number(arg("minutes", "30"));
const chaos = Number(arg("chaos", "1")) as 0 | 1 | 2;
const out = arg("out", "");
const seeds = Number(arg("seeds", "1"));

const totals: Record<RuleId, number> = { R1: 0, R2: 0, R3: 0, R4: 0, R5: 0 };
const firstFail: Partial<Record<RuleId, number>> = {};

for (let s = seed; s < seed + seeds; s++) {
  const w = createWorld({ seed: s });
  scheduleChaos(w, chaos, minutes);
  w.advance(minutes * 60_000);
  for (const k of Object.keys(totals) as RuleId[]) {
    totals[k] += w.referee.counts[k];
    if (w.referee.counts[k] > 0 && firstFail[k] === undefined) firstFail[k] = s;
  }
  if (out && s === seed) writeFileSync(out, w.exportJsonl());
  if (seeds === 1) {
    console.log(`seed ${s}: ${w.events.length} events, ${w.referee.violations.length} whistles`);
    for (const v of w.referee.violations.slice(0, 10)) {
      console.log(`  [${v.rule}] t=${Math.round(v.t / 1000)}s ${v.message} (trace ${v.traceId})`);
    }
  }
}

console.log(`\n${seeds} run(s), ${minutes} min each, chaos level ${chaos}`);
for (const k of Object.keys(RULES) as RuleId[]) {
  const mark = totals[k] === 0 ? "ok " : "🚨 ";
  const first = firstFail[k] !== undefined ? ` (first seen with seed ${firstFail[k]})` : "";
  console.log(`${mark} ${k} ${RULES[k]}: ${totals[k]}${first}`);
}
