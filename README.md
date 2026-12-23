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
