# Agent-N — Verification Bundle

### A forward, pre-registered, publicly graded election forecast. Public data only. Run it, try to break it.

Agent-N is a forward election-forecasting method. This bundle is the scripts and **public election data** needed to reproduce its core claims, including a county-level forecast that was **sealed before the vote** and can be graded in the open against certified results. It deliberately leaves out the compute-heavy engine and any private data. The point is simple: run it, and try to break it. If it survives your scrutiny, that is the validation that matters.

Author: Brant Hindman · [branthindman.com](https://branthindman.com) · white paper: [branthindman.com/papers/agent-n-whitepaper.pdf](https://branthindman.com/papers/agent-n-whitepaper.pdf)

## Setup
```
npm install          # installs tsx (the only dependency)
```

## Run it (each reproduces a claim)
```
npm run validate:generals      # the headline: one FROZEN structure graded on 3 past governor generals
                               #   -> 2018 Spearman 0.983 · 2022 0.981 · 2014 0.934 (mean 0.966)
npm run validate:forward       # retrodiction 0.961 vs FORWARD (poll-seeded, held-out) 0.961 — barely drops
npm run validate:portfolio     # structure fit on Governor applied COLD to 3 unseen races -> 2.51pp out-of-race
npm run validate:sealed        # the pre-registered forward Nov-2026 governor-general county forecast

# the reactive-scenario MECHANISM, adversarially stress-tested
npm run validate:coupling      # instrument self-test: detects real signal, rejects a null
npm run validate:coupling-real # real N=120 run -> p=2e-4, survives permutation / bootstrap / jackknife / trim

# NEGATIVE results — published on purpose; please verify them too
npm run validate:washout       # statewide topline ~ the poll -> no edge on "who wins"
npm run validate:baseline      # RED-TEAM: method vs the FAIR "uniform swing" baseline (honest 1-1 split)
```

## Verify the sealed forecast
`data/counterfactual/governor-general-sealed-forecast.json` is a pre-registered, forward, county-level forecast of the 2026 California Governor general (Becerra vs Hilton), produced in **August 2026** from frozen inputs (a pre-election poll seed and a county structure frozen from the June primary fit). No outcome touches it. The graded claim is the **county map** — Spearman and MAE of predicted versus certified county margin across 58 counties — not who-wins, since the statewide topline is just the seed poll.

SHA-256 of the sealed file:
```
27716d4dbc6a4ac3a955543e79574eaf2dff1a23b9549b2a4ed34cf0496b5eaa
```
Confirm it is unchanged:
```
shasum -a 256 data/counterfactual/governor-general-sealed-forecast.json
```
Pre-election provenance is public: the sealed 151-race board was committed to [github.com/omosha/agent-n-site](https://github.com/omosha/agent-n-site) in the dated seal commit [`e36075f`](https://github.com/omosha/agent-n-site/commit/e36075f2c574) on **2026-10-13, 21 days before the Nov 3 vote**, with a one-command `verify.py` and the graded board live at [agent-n-site.vercel.app](https://agent-n-site.vercel.app). This county forecast is the sealed governor projection from that board. To re-grade it here, drop the certified 2026 general county results in as `data/benchmarks/ca-gov-general-2026-by-county.json` and run `npm run validate:sealed`.

## How to read it (the discipline)
- **Every instrument ships with a synthetic self-test** it must pass (detect real signal, reject a null) *before* it scores real data. Read those first — they are how the method keeps itself honest.
- **No leakage:** forward forecasts are seeded from a pre-election poll; no outcome ever sets appeal. Held-out units are never in the fit.
- **No LLM votes.** A calibrated conditional-logit votes a faithful (raked) electorate over sourced features. The agent layer is confined to the reactive-scenario role.

## The honest scorecard
| Claim | Status | Reproduce with |
|---|---|---|
| Forward-graded county accuracy | **Proven** (3 generals + out-of-race) | `generals`, `forward`, `portfolio` |
| Beat a market on statewide "who wins" | **Disproven** (topline ~ poll) | `washout` |
| Reactive coupling (scenario engine) | **Proven in-sample** (adversarial) | `coupling`, `coupling-real` |
| Per-voter individuation | **Disproven** (THEATER) | white paper |
| Out-of-sample counterfactual seal | **Open** | — |

## What's here
- `scripts/` — the reproducible validation scripts (self-contained TypeScript, run via tsx).
- `data/` — **public** election data: CA county registration/demographics, certified by-county governor results (2014/2018/2022 general + 2026 primary), a public poll, and the simulation run-records for the mechanism tests. No PII.
- `docs/WHITEPAPER-agent-n-2026-08-15.md` — the full technical writeup.

## License
MIT. See `LICENSE`.

*Pushback, or something that does not hold? That is exactly what I want to hear.*
