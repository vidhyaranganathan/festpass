// Headless run that writes the event log.
// npm run sim -- --seed 42 --minutes 30 --chaos 1 --out events.jsonl
import { writeFileSync } from "node:fs";
import { createWorld, scheduleChaos } from "@festpass/world";

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const seed = Number(arg("seed", "42"));
const minutes = Number(arg("minutes", "30"));
const chaos = Number(arg("chaos", "1")) as 0 | 1 | 2;
const out = arg("out", `events-seed${seed}.jsonl`);

const w = createWorld({ seed, maxEvents: Number.MAX_SAFE_INTEGER });
scheduleChaos(w, chaos, minutes);
w.advance(minutes * 60_000);
writeFileSync(out, w.exportJsonl());

const kinds = new Map<string, number>();
for (const e of w.events) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
console.log(`seed ${seed}, ${minutes} min, chaos level ${chaos}: ${w.events.length} events -> ${out}`);
for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(20)} ${n}`);
