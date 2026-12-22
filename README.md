# FestPass 🎪

Login and access for a music festival with stages in 3 regions (US, EU, APAC).
A fun way to learn distributed auth, chaos testing and formal verification.

**Break it, and watch the referee.**

## How it maps to Auth0

| Festival | Auth0 |
|---|---|
| Wristband (10 min) | Access token |
| Voucher | Refresh token |
| Swap voucher for new wristband + voucher | Refresh token rotation |
| Voucher used twice cancels the chain | Reuse detection |
| VIP pass | Scope |
| Security bans a fan | Revocation |
| Wristband colour changes | Signing key rotation |
| Stage guard | API checking JWTs |
| Thief | Attacker with a stolen token |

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
  referee/     reads the event log and flags broken rules
apps/
  web/         the game page (Next.js)
  cli/         headless runs for many seeds
tests/         happy-path system tests
```

Each region runs its own `auth`, `gate` and `sync`:

```
        US                    EU                   APAC
  auth  gate  sync      auth  gate  sync     auth  gate  sync
               └──────── sync ↔ sync ↔ sync ────────┘
```

Everything runs on **virtual time from one seed**: the same seed replays the exact same run.
This is deterministic simulation testing (DST).

## The rules (checked by the referee)

| | Rule |
|---|---|
| R1 | A banned fan gets into no stage after 30 seconds |
| R2 | Each voucher works only once |
| R3 | The VIP stage never admits a non-VIP |
| R4 | A colour change never turns away a valid wristband |
| R5 | An honest fan is never locked out by their own retry |

## Version 1: built the straightforward way, on purpose

The happy-path system tests all pass. Under chaos, every rule breaks.
Known weak spots are marked `NAIVE` in the code. Finding and fixing them properly
(with TLA+) is the next phase.

## Run it

```bash
npm install
npm test                       # happy-path system tests
npm run sim -- --seed 42 --minutes 60 --chaos 2          # one chaotic run
npm run sim -- --seed 1 --seeds 50 --minutes 60 --chaos 1 # 50 seeds
npm run sim -- --seed 42 --out events.jsonl               # save the event log
npm run dev                    # game page on http://localhost:3000
```

Chaos levels: 0 calm, 1 moderate, 2 wild.
