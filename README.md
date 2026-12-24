# FestPass 🎪

Login and access for a music festival with stages in 3 regions (US, EU, APAC).
Log in, swap vouchers, move between stages, and see how the regions keep in sync.

## Architecture

Microservices in one monorepo. Services talk **only** through messages defined in `contracts`.

```
packages/
  contracts/   message types shared by every service
  runtime/     virtual clock, seeded randomness, event queue
  world/       wires 3 regions together over a fake network, plus fans, thief, chaos
services/
  auth/        issues wristbands and vouchers, rotation, reuse detection, bans, keys
  gate/        stage guards: check wristbands locally
  sync/        copies auth changes to other regions
apps/
  web/         the festival page (Next.js)
  cli/         headless runs that write the event log
tests/         system tests
```

Each region runs its own `auth`, `gate` and `sync`:

```
        US                    EU                   APAC
  auth  gate  sync      auth  gate  sync     auth  gate  sync
               └──────── sync ↔ sync ↔ sync ────────┘
```

Everything runs on **virtual time from one seed**: the same seed replays the exact same run.
This is deterministic simulation testing (DST).

## Logs

Every request and message is logged as one JSON line, with a trace id that follows a request
across services and regions. Download it from the page, or write it from the CLI.

## Run it

```bash
npm install
npm test                       # system tests
npm run sim -- --seed 42 --minutes 60 --chaos 2 --out events.jsonl   # headless run, writes the log
npm run dev                    # game page on http://localhost:3000
```

Chaos levels: 0 calm, 1 moderate, 2 wild.

## The company run by AI agents

A second simulation on the same clock and seeded randomness, at `/company`. Seven agents work in three
offices with real-style logins. One goes rogue. A referee made of plain code checks what got through.
The site has three pages: `/company` (watch a day), `/company/compare` and `/company/break`.

```
packages/company/
  services/login   checks passwords, swaps logins for 5-minute badges, handles acting for a person
  services/guard   checks the badge on every tool use
  services/sync    spreads cancelled logins between offices, in three different ways
  brains           what each agent decides to do (scripts by default)
  referee          five rules, checked from the event log only
```

```bash
npm run company -- run --seed 5 --trouble 2 --out company.jsonl
npm run company -- replay company.jsonl                          # the exact same run again
npm run company -- compare --seeds 200                           # the three setups side by side
npm run company -- hunt --flaw never-stops-trusting --trouble 1  # find a run that exposes a planted bug
```

To let a real AI model play the rogue and the security agent (costs money per decision, capped by `--max-calls`):

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run company -- run --ai rogue,security --minutes 10 --max-calls 150 --out ai-run.jsonl
```

What it leaves out: badge signatures are a stand-in, not real cryptography; all offices share one perfect clock;
and only traffic between offices can fail, never an agent's link to its own office.
