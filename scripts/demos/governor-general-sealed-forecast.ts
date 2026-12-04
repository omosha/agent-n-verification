#!/usr/bin/env npx tsx
/**
 * governor-general-sealed-forecast.ts — the SEALED NOVEMBER ENVELOPE.
 *
 * A pre-registered, forward, county-level forecast of the CA Governor GENERAL (Becerra D vs Hilton R,
 * Nov 3 2026), produced in AUGUST — before the vote — from FROZEN inputs:
 *   - appeal seeded from a real pre-election poll (PPIC, fielded Jun 29–Jul 6 2026): Becerra 61 / Hilton 36
 *   - the GENERIC PARTISAN county structure frozen from the June primary fit (portfolio-cross-race-test):
 *       bPool 2.905 ; D: inc -0.040 bach 0.094 ; R: inc 0.040 bach -0.094
 * NO outcome touches this. It is the cross-sectional SHAPE (58-county margins) that we seal and grade.
 *
 * HONEST FRAME (stated in the sealed doc): the STATEWIDE topline ≈ the seed poll — we claim NO edge on
 * who-wins (a poll/market owns that). The graded claim is the COUNTY MAP: Spearman + MAE of predicted
 * vs certified county Becerra−Hilton margin across 58 counties, scored on Nov 3.
 *
 * Run: npx tsx scripts/demos/governor-general-sealed-forecast.ts
 */
import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
const D = (p: string) => resolve(__dirname, "..", "..", p);

const reg = JSON.parse(readFileSync(D("data/electorate/ca-county-registration-2026.json"), "utf8")) as Record<string, { demPct: number; repPct: number }>;
const demo = JSON.parse(readFileSync(D("data/electorate/ca-county-demographics-2026.json"), "utf8")) as Record<string, { income: number; bachelorPct: number }>;
const govBy = JSON.parse(readFileSync(D("data/benchmarks/ca-gov-primary-2026-by-county.json"), "utf8")).counties as Record<string, Record<string, number>>;

// ── FROZEN INPUTS (nothing here is fit to the general outcome) ──────────────
const POLL = { "Xavier Becerra": 0.55, "Steve Hilton": 0.37 }; // Berkeley IGS ~Aug 13 2026 (LIKELY VOTERS, most recent)
const POLL_META = { source: "UC Berkeley IGS", field: "2026-08-13", type: "likely voters (n=2310, ±2.5)", note: "most recent LV poll; PPIC Jul LV had 61/36 — consensus Becerra +18..+25", url: "https://www.270towin.com/2026-governor-election/california" };
const PARTY: Record<string, "D" | "R"> = { "Xavier Becerra": "D", "Steve Hilton": "R" };
const STRUCT = { bPool: 2.905, incD: -0.04, bachD: 0.094, incR: 0.04, bachR: -0.094 }; // frozen from primary fit
const CANDS = Object.keys(POLL);

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };

const counties = Object.keys(govBy).filter((c) => reg[c] && demo[c]);
const mi = mean(counties.map((c) => demo[c].income)), si = std(counties.map((c) => demo[c].income));
const mb = mean(counties.map((c) => demo[c].bachelorPct)), sb = std(counties.map((c) => demo[c].bachelorPct));
const mDem = mean(counties.map((c) => reg[c].demPct)), mRep = mean(counties.map((c) => reg[c].repPct));

// raw structural Becerra-vs-Hilton LOG-ODDS per county (level not yet anchored)
function rawLogOdds(county: string): number {
  const zInc = (demo[county].income - mi) / si, zBach = (demo[county].bachelorPct - mb) / sb;
  const dDem = reg[county].demPct - mDem, dRep = reg[county].repPct - mRep;
  const utilB = STRUCT.bPool * dDem + STRUCT.incD * zInc + STRUCT.bachD * zBach;
  const utilH = STRUCT.bPool * dRep + STRUCT.incR * zInc + STRUCT.bachR * zBach;
  return utilB - utilH;
}

// turnout weight proxy = primary total votes per county
const turnout: Record<string, number> = {};
for (const c of counties) turnout[c] = Object.values(govBy[c]).reduce((a, b) => a + b, 0);
const W = counties.reduce((s, c) => s + turnout[c], 0);

// LEVEL ANCHOR: the poll owns the topline; the structure only bends the county SHAPE.
// Solve for a global offset δ s.t. turnout-weighted statewide Becerra share == poll two-way share.
const L: Record<string, number> = {}; for (const c of counties) L[c] = rawLogOdds(c);
const pollB2 = POLL["Xavier Becerra"] / (POLL["Xavier Becerra"] + POLL["Steve Hilton"]); // two-way poll share
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const stateBofDelta = (d: number) => counties.reduce((s, c) => s + turnout[c] * sigmoid(L[c] + d), 0) / W;
let lo = -12, hi = 12; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (stateBofDelta(mid) < pollB2) lo = mid; else hi = mid; }
const delta = (lo + hi) / 2;

const rows = counties.map((c) => { const sB = sigmoid(L[c] + delta); return { county: c, share: { "Xavier Becerra": sB, "Steve Hilton": 1 - sB }, margin: 2 * sB - 1 }; }).sort((a, b) => b.margin - a.margin);
const stateB = stateBofDelta(delta), stateH = 1 - stateB;

console.log("\n══ SEALED — CA Governor GENERAL forward county forecast (Becerra vs Hilton, Nov 3 2026) ══");
console.log(`   seed poll: ${POLL_META.source} ${(100 * POLL["Xavier Becerra"]).toFixed(0)}/${(100 * POLL["Steve Hilton"]).toFixed(0)} (${POLL_META.field}, ${POLL_META.type})`);
console.log(`   frozen structure: bPool ${STRUCT.bPool} (from primary fit) · ${counties.length} counties (of 58; ${58 - counties.length} small rural counties pending registration data)\n`);
console.log(`   STATEWIDE (turnout-weighted, ≈ poll by design — NOT the graded claim):  Becerra ${(100 * stateB).toFixed(1)} / Hilton ${(100 * stateH).toFixed(1)}  (margin +${(100 * (stateB - stateH)).toFixed(1)})`);
console.log(`\n   GRADED CLAIM = the ${counties.length}-county margin SHAPE. Most/least Becerra-favorable:`);
const show = (r: any) => `      ${r.county.padEnd(16)} Becerra−Hilton  ${r.margin >= 0 ? "+" : ""}${(100 * r.margin).toFixed(1)}pp`;
rows.slice(0, 5).forEach((r) => console.log(show(r)));
console.log("      ...");
rows.slice(-5).forEach((r) => console.log(show(r)));

// freeze the sealed artifact
const sealed = {
  _sealed: "CA Governor GENERAL 2026 — pre-registered forward county forecast. NO post-hoc edits after the witnessed seal timestamp.",
  race: "ca-gov-general-2026", candidates: CANDS, resolveBy: "2026-11-03",
  producedInputsFrozen: { seedPoll: POLL, pollMeta: POLL_META, structure: STRUCT },
  gradedClaim: { primary: `Spearman + MAE of predicted vs certified county Becerra−Hilton margin across ${counties.length} counties (of 58; ${58 - counties.length} pending registration data)`, disclosedNonClaim: "statewide topline ≈ seed poll; NO who-wins edge claimed" },
  noLeakage: "no outcome enters this file; graded only after Nov 3 against certified county results",
  sealedAt: null, witness: "Brant (timestamp at seal)",
  statewide: { Becerra: stateB, Hilton: stateH },
  countyMargins: Object.fromEntries(rows.map((r) => [r.county, Number((r.margin).toFixed(4))])),
};
writeFileSync(D("data/counterfactual/governor-general-sealed-forecast.json"), JSON.stringify(sealed, null, 2));
console.log("\n   → frozen to data/counterfactual/governor-general-sealed-forecast.json (sealedAt:null — witness to stamp)\n");
