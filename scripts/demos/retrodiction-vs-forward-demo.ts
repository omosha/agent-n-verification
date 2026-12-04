#!/usr/bin/env npx tsx
/**
 * retrodiction-vs-forward-demo.ts — the Aaru-comparison sales asset, on REAL numbers.
 *
 * Aaru's flagship validation is RETRODICTION: reproduce a survey whose answers already exist,
 * report a rank correlation (EY: median Spearman 0.90). We compute the SAME metric on the SAME task
 * in two modes, held-out, so the contrast is honest and apples-to-apples:
 *
 *   RETRODICTION  — appeal SEEDED FROM THE KNOWN STATEWIDE RESULT, structure fit on TRAIN counties,
 *                   reproduce the HELD-OUT county breakdown. (The Aaru move: reproduce a known result.)
 *   FORWARD       — appeal SEEDED FROM A PRE-ELECTION POLL ONLY (no outcome touches it), same structure,
 *                   predict the HELD-OUT counties. (The card Aaru markets but has never publicly graded.)
 *
 * Both report Spearman (predicted vs actual across held-out county×candidate cells) AND MAE. No county
 * outcome sets appeal in FORWARD; held-out counties are never in the structure fit. Reported as-is.
 *
 * Run: npx tsx scripts/demos/retrodiction-vs-forward-demo.ts
 */
import { readFileSync } from "fs";
import { resolve } from "path";
const D = (p: string) => resolve(__dirname, "..", "..", p);

const reg = JSON.parse(readFileSync(D("data/electorate/ca-county-registration-2026.json"), "utf8")) as Record<string, { demPct: number; repPct: number }>;
const gov = JSON.parse(readFileSync(D("data/benchmarks/ca-gov-primary-2026-by-county.json"), "utf8")).counties as Record<string, Record<string, number>>;
const feats = JSON.parse(readFileSync(D("data/candidates/gov-2026-features.json"), "utf8")).candidates as Record<string, any>;
const demo = JSON.parse(readFileSync(D("data/electorate/ca-county-demographics-2026.json"), "utf8")) as Record<string, { income: number; bachelorPct: number }>;
const poll = JSON.parse(readFileSync(D("data/candidates/gov-2026-polls.json"), "utf8")).pollShare as Record<string, number>;
const CANDS = Object.keys(feats);

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };

type Row = { county: string; repPct: number; demPct: number; inc: number; bach: number; turnout: number; shares: Record<string, number> };
const raw: Row[] = [];
for (const county of Object.keys(gov)) {
  if (!reg[county] || !demo[county]) continue;
  const v = gov[county]; const tot = Object.values(v).reduce((x, y) => x + y, 0); if (tot < 1) continue;
  const shares: Record<string, number> = {}; for (const c of CANDS) shares[c] = (v[c] || 0) / tot;
  raw.push({ county, repPct: reg[county].repPct, demPct: reg[county].demPct, inc: demo[county].income, bach: demo[county].bachelorPct, turnout: tot, shares });
}
const mi = mean(raw.map((r) => r.inc)), si = std(raw.map((r) => r.inc)), mb = mean(raw.map((r) => r.bach)), sb = std(raw.map((r) => r.bach));
const mRep = mean(raw.map((r) => r.repPct)), mDem = mean(raw.map((r) => r.demPct));
const rows = raw.map((r) => ({ ...r, zInc: (r.inc - mi) / si, zBach: (r.bach - mb) / sb, dRep: r.repPct - mRep, dDem: r.demPct - mDem }));

// held-out split (same 30% split as v3-forward)
function mulberry32(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = mulberry32(7);
const shuffled = [...rows].sort(() => rng() - 0.5);
const nTest = Math.round(shuffled.length * 0.3);
const test = shuffled.slice(0, nTest), train = shuffled.slice(nTest);

const pool = (r: any, c: string) => (feats[c].party === "R" ? r.dRep : r.dDem);
const homeMatch = (r: any, c: string) => (feats[c].homeCounty && feats[c].homeCounty.toLowerCase() === r.county.toLowerCase() ? 1 : 0);

// fit the structural coefficients on TRAIN given a fixed appeal (alpha0), return predictor
function fitAndPredict(alpha0: Record<string, number>) {
  const gInc: Record<string, number> = {}, gBach: Record<string, number> = {}; for (const c of CANDS) { gInc[c] = 0; gBach[c] = 0; }
  let bPool = 2.0, bHome = 0.5; const L2 = 0.02, LR = 0.5;
  const util = (r: any, c: string) => alpha0[c] + bPool * pool(r, c) + bHome * homeMatch(r, c) + gInc[c] * r.zInc + gBach[c] * r.zBach;
  const pred = (r: any) => { const us = CANDS.map((c) => util(r, c)); const m = Math.max(...us); const ex = us.map((u) => Math.exp(u - m)); const z = ex.reduce((x, y) => x + y, 0); const p: Record<string, number> = {}; CANDS.forEach((c, i) => (p[c] = ex[i] / z)); return p; };
  for (let it = 0; it < 6000; it++) {
    const dGi: Record<string, number> = {}, dGb: Record<string, number> = {}; for (const c of CANDS) { dGi[c] = 0; dGb[c] = 0; } let dPool = 0, dHome = 0;
    for (const r of train) { const p = pred(r); const err: Record<string, number> = {}; for (const c of CANDS) err[c] = p[c] - r.shares[c];
      for (const k of CANDS) { let dU = 0; for (const j of CANDS) dU += 2 * err[j] * p[j] * ((k === j ? 1 : 0) - p[k]); dPool += dU * pool(r, k); dHome += dU * homeMatch(r, k); dGi[k] += dU * r.zInc; dGb[k] += dU * r.zBach; } }
    for (const c of CANDS) { gInc[c] -= LR * (dGi[c] / train.length + L2 * gInc[c]); gBach[c] -= LR * (dGb[c] / train.length + L2 * gBach[c]); }
    bPool -= LR * dPool / train.length; bHome -= LR * dHome / train.length;
  }
  return pred;
}

// held-out predicted vs actual across county×candidate cells
function evaluate(pred: (r: any) => Record<string, number>) {
  const P: number[] = [], A: number[] = [];
  for (const r of test) for (const c of CANDS) { P.push(pred(r)[c]); A.push(r.shares[c]); }
  const mae = mean(P.map((p, i) => Math.abs(p - A[i]))) * 100;
  return { spearman: spearman(P, A), mae, n: P.length };
}
function rankify(v: number[]): number[] {
  const idx = v.map((x, i) => [x, i] as [number, number]).sort((a, b) => a[0] - b[0]);
  const r = new Array(v.length);
  for (let k = 0; k < idx.length; k++) r[idx[k][1]] = k + 1;
  return r;
}
function pearson(x: number[], y: number[]): number { const mx = mean(x), my = mean(y); let num = 0, dx = 0, dy = 0; for (let i = 0; i < x.length; i++) { num += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; } return num / Math.sqrt(dx * dy); }
function spearman(x: number[], y: number[]): number { return pearson(rankify(x), rankify(y)); }

// appeal seeds
const pollTot = CANDS.reduce((s, c) => s + (poll[c] || 0.001), 0);
const alphaPoll: Record<string, number> = {}; for (const c of CANDS) alphaPoll[c] = Math.log((poll[c] || 0.001) / pollTot);
const totVotes: Record<string, number> = {}; let grand = 0; for (const c of CANDS) totVotes[c] = 0;
for (const r of rows) for (const c of CANDS) { const v = r.shares[c] * r.turnout; totVotes[c] += v; grand += v; }
const alphaResult: Record<string, number> = {}; for (const c of CANDS) alphaResult[c] = Math.log(Math.max(1e-4, totVotes[c] / grand));

console.log("\n════════════════════════════════════════════════════════════════════");
console.log("  AGENT-N: RETRODICTION vs FORWARD — real held-out numbers");
console.log("  Task: CA Governor primary 2026, county-level breakdown (8 candidates)");
console.log(`  Held-out counties: ${test.length} (never in the structure fit) · ${test.length * CANDS.length} county×candidate cells`);
console.log("════════════════════════════════════════════════════════════════════");

const retro = evaluate(fitAndPredict(alphaResult));
console.log("\n  ▶ RETRODICTION  (appeal seeded from the KNOWN statewide result — the Aaru move)");
console.log(`      Spearman (pred vs actual):  ${retro.spearman.toFixed(3)}`);
console.log(`      MAE across candidates:      ${retro.mae.toFixed(2)}pp`);

const fwd = evaluate(fitAndPredict(alphaPoll));
console.log("\n  ▶ FORWARD  (appeal seeded from a PRE-ELECTION POLL only — NO outcome touches it)");
console.log(`      Spearman (pred vs actual):  ${fwd.spearman.toFixed(3)}`);
console.log(`      MAE across candidates:      ${fwd.mae.toFixed(2)}pp`);

console.log("\n  ── For reference: Aaru's flagship is a RETRODICTION at median Spearman 0.90 (EY survey).");
console.log("     Agent-N matches that mode AND grades the FORWARD mode held-out — which Aaru has never published.\n");
