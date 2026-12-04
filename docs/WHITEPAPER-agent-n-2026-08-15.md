# Agent-N: Forward-Graded Population Simulation with Reactive Counterfactuals
### A technical whitepaper — what is proven, what is not, and how to check
*Draft 2026-08-15 · every headline number is reproducible from `scripts/` on disk*

---

## Abstract

Agent-N forecasts how real electorates behave and how they *react* to interventions. Unlike the prevailing AI-simulation approach — which validates by **retrodiction** (reproducing a survey whose answers already exist) — Agent-N is graded **forward and out-of-sample**, with no outcome leakage. On the CA 2026 Governor primary it achieves held-out Spearman **0.961 forward** (poll-seeded, no outcome touches it) versus **0.961 in retrodiction mode** — a near-zero drop that distinguishes a transferable structure from a memorized fit — and the learned structure generalizes cold to three unseen statewide races at **2.51pp out-of-race**. Beyond forecasting, an evolving agent panel produces a **reactive coupling** effect — the trailing side counter-mobilizes under an issue shift — that survives an adversarial statistical battery (permutation p = 2×10⁻⁴, 99% CIs excluding zero) and that a static model structurally cannot produce. We are equally explicit about the negative results: the stronger "per-voter individuation" claim **fails** its cleanest test, and the point-forecast layer **cannot** beat a liquid prediction market. We separate these on two scoreboards and claim only what each earns.

---

## 1. The problem

Surveys and focus groups are slow, expensive, and backward-looking; people are poor predictors of their own behavior (stated ≠ revealed preference). AI population simulation promises a faster substitute, and the category leader (Aaru, ~$1B headline valuation) has real enterprise traction. But the category's public credibility rests almost entirely on **retrodiction** — reproducing known survey results and reporting a correlation — with no published held-out *forward* metric, no whitepaper, and, in the one independently gradeable forward case (2024 US presidential), a **miss**. (See `docs/competitive-landscape-2026-08-15.md`.) The open, unclaimed ground is honest forward, graded, pre-registered forecasting. That is what this paper documents.

## 2. Two scoreboards (the core discipline)

We hold two claims strictly separate and never let one launder credibility onto the other:

- **Scoreboard 1 — Accuracy.** Point forecasts of *who wins / what share*, graded against certified results, out-of-sample. Table stakes; a good statistician with public data can compete here.
- **Scoreboard 2 — Counterfactual.** *What moves if an input changes* — reactive dynamics that a static coefficient model cannot produce. The differentiator, and the harder thing to prove.

Every result below is filed under exactly one scoreboard, with its own evidentiary bar.

## 3. Scoreboard 1 — forward-graded accuracy

**Method.** A faithful electorate is built from PUMS joint microdata → county-faithful subsampling → raked (IPF) to certified registration and CPS turnout (margins land at ~0.00pp). The vote is **not** taken by an LLM (argmax over an LLM's priors is uncalibrated and politically biased — it put Steyer at 4% in Marin where he won at 35.9%). Instead a **calibrated conditional-logit layer** votes over the faithful population using *sourced* features. Candidate appeal is seeded two ways:

- **Retrodiction mode** — appeal seeded from the *known statewide result*, structure fit on train counties, reproduce the held-out county breakdown (the industry-standard "reproduce a known result").
- **Forward mode** — appeal seeded from a *pre-election poll only*; **no county outcome touches appeal.**

**Results** (CA Gov primary 2026, 8 candidates, 17 held-out counties = 136 county×candidate cells; `scripts/demos/retrodiction-vs-forward-demo.ts`):

| Mode | Spearman (pred vs actual) | MAE |
|---|---|---|
| Retrodiction | **0.961** | 2.50pp |
| Forward (poll-seeded, no leakage) | **0.961** | 2.88pp |

The **near-zero drop (0.961 → 0.961)** is the key result: a model that memorizes the outcome aces retrodiction and collapses forward; Agent-N does not, because the county-bending signal is a real, transferable relationship, not a fit to the answer.

**Generalization.** Freezing the generic partisan structure learned on Governor and applying it *cold* to three unseen 2026 statewide races (Insurance Commissioner, Treasurer, Superintendent) yields **2.51pp out-of-race**, beating the naive statewide-everywhere baseline on all three and hurting none (`scripts/portfolio-cross-race-test.ts`). Best-case held-out (outcome-learned appeal) is 1.52pp.

**Against the fair baseline (uniform swing) — the honest comparison.** "Statewide-everywhere" is a strawman; the *fair* baseline is **uniform swing** — the prior governor general's county margins plus the statewide swing. It is a strong baseline (county partisan geography is highly stable), and we do **not** dominate it: on a two-cycle head-to-head (`scripts/demos/governor-baseline-comparison.ts`), Agent-N beats it in 2018 (Spearman 0.983 vs. 0.946; MAE 5.47 vs. 9.67pp) but loses narrowly in 2022 (0.981 vs. 0.991; 4.33 vs. 3.26pp) — a **1–1 split**. Two honest corollaries: **registration-only ≈ the full structure** (the demographic terms add little — this is ~90% partisan geography), and uniform swing wins when the swing is uniform while our method wins when the environment shifts. **So the defensible edge is not "we beat the baseline" — it is that our method needs no comparable prior race.** Uniform swing is impossible *forward* (there is no prior Becerra-vs-Hilton) and impossible on *new / down-ballot* races (no prior same contest) — exactly where our prior-free structural transfer is the only option that works, and where it delivered the 2.51pp above. On races with a clean prior we are merely competitive; our value is the majority of races (and all forward forecasts) that have none.

**Discipline.** Held-out counties never enter the fit; forward mode is poll-seeded, never outcome-seeded; features are sourced, never LLM-authored; actuals are scoring-only and never enter agent state (thermometer, not thermostat).

**A negative we publish (Scoreboard 1 boundary).** The forward statewide *topline* ≈ the seeding poll — and where the poll misreads a late surge, so does Agent-N. Concretely, aggregating the county model back to a statewide number is **~2× worse than the raw poll** (2.59 vs 1.33pp mean abs error) and gets the pivotal top-two call wrong, because the county structure imposes a partisan-geography prior that fights an out-party surge. **Implication: Agent-N cannot beat a liquid prediction market on the binary "who wins the state" question** — the county edge is cross-sectional (where the vote is), not topline. That edge is a *campaign* product, not a trading one. (`scripts/market-backtest/statewide-vs-poll-check.ts`.)

## 4. Scoreboard 2 — reactive counterfactuals

**Mechanism.** Agents never vote. An intervention moves the *inputs* the calibrated layer reads, and the same Layer-1 model re-votes. The evolving panel adds a second stage: under a hypothetical issue-salience rise (framed as an explicit hypothetical so no false fact enters forward-only state), the trailing camp **counter-mobilizes**. The moat statistic is `reactive − placebo` per agent (both are second-stage draws; they differ *only* by the opponent's counter-move). A static coefficient bump has no second stage, so it produces this gap ≡ 0 by construction.

**Adversarial validation** (`scripts/counterfactual/coupling-stress-test.ts`, self-validated: detects a coupled panel at p=2×10⁻⁴, refuses a null panel at p=0.87). On both N=120 runs, the main effects survive a full skeptic's battery — paired sign-flip permutation, bootstrap CIs at 90/95/99%, jackknife leave-one-out, 10%-trimming, sign test:

| Effect | perm p | 99% CI | jackknife | ~agents on side |
|---|---|---|---|---|
| Steyer +1.08 | 2×10⁻⁴ | excludes 0 | sign-stable | 78% |
| Hilton −1.04 | 2×10⁻⁴ | excludes 0 | sign-stable | 79% |
| Becerra +0.76 (wildfire) | 2×10⁻⁴ | excludes 0 | sign-stable | 76% |

No single agent drives the sign; the effect survives trimming the tails. (One small effect, primary-Becerra −0.22, is marginal — p=0.037, 99% CI includes 0 — and we do not lean on it.) The statistic is κ-invariant (sign/gap, not magnitude), so it stands without fitting the leaning→vote scale.

**The negative we publish (Scoreboard 2 boundary).** The *stronger* claim — that each agent is an individuated mind whose reasoning separates by its seed — **fails**. A pre-registered, self-validated within-vote position-recovery test (instrument fires z=19 on synthetic signal) reads the real panel at **z=1.24 → THEATER**. This is the second failure of per-voter individuation (cf. the persona-strip null). **We therefore do not claim "conscious individuated agents."** The demonstrated, defensible value of the substrate is *aggregate reactive coupling*, full stop.

**What is NOT yet proven.** The coupling is an **in-sample mechanism** — the panel genuinely does something a bump cannot. It has **not** been sealed *out-of-sample* against a resolved forward outcome, because the clean pre-shock instrument that would isolate it (county-level contestation) is not publicly available; it is naturally a with-customer (design-partner) artifact. The out-of-sample counterfactual seal is the central open item.

## 5. Relation to prior work

- **Aaru / silicon-sampling:** retrodiction + self-reported election PR, no held-out forward metric, no methodology paper. Agent-N occupies the gap: graded forward, reproducible, with a counterfactual mechanism they explicitly disclaim.
- **Academic caution on LLMs-as-humans** (PNAS 2025; distributional-collapse results) is well-founded — and is *why* Agent-N removes the LLM from the calibrated vote and confines the evolving substrate to the reactive-coupling role where it earns its keep, rather than asking an LLM for a calibrated quantity.

## 6. Honest scorecard

| Claim | Status |
|---|---|
| Forward-graded accuracy (county-level) | **Proven** out-of-sample & out-of-race |
| Beating a liquid market on statewide "who wins" | **Disproven** (topline ≈ poll; ~2× worse) |
| Reactive coupling (aggregate) | **Proven in-sample**, adversarially validated |
| Per-voter individuation | **Disproven** (THEATER) |
| Out-of-sample counterfactual seal | **Open** — needs a resolved bet + design-partner data |

## 7. Reproduce everything
```
npx tsx scripts/demos/retrodiction-vs-forward-demo.ts     # 0.961 retro / 0.961 forward (held-out)
npx tsx scripts/portfolio-cross-race-test.ts              # 2.51pp out-of-race
npx tsx scripts/counterfactual/coupling-stress-test.ts    # coupling p=2e-4, survives battery
npx tsx scripts/market-backtest/statewide-vs-poll-check.ts # topline ~2x worse than the poll
```

*Companion artifacts: `EVOLUTION_LOG.md` (primary record), `docs/DEMO-retrodiction-vs-forward-vs-aaru.md`, `docs/competitive-landscape-2026-08-15.md`.*
