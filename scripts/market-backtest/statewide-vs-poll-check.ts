#!/usr/bin/env npx tsx
/**
 * statewide-vs-poll-check.ts — the decisive, ~1-hour check behind the SPEC ADDENDUM (2026-08-02).
 *
 * Claim under test: at the STATEWIDE level (the quantity a binary prediction market prices),
 * Layer-1's forward forecast ≈ the seed poll — because every structural term is a mean-zero county
 * DEVIATION and cancels on turnout-weighted aggregation. If true, Layer-1 cannot beat a statewide
 * binary market beyond the poll, and the county disaggregation edge (real, but sub-state) has no
 * market venue.
 *
 * Method: replicate v3-forward's model, fit the structural coefficients on ALL 58 counties (the
 * model's BEST case — no held-out penalty), then turnout-weight-aggregate the county predictions to
 * a statewide share and compare to (a) the poll and (b) the certified actual. Turnout weights are
 * ACTUAL county turnout — deliberately generous; a real forecast wouldn't know it, so if the topline
 * still ≈ poll even WITH real turnout, the washout conclusion holds a fortiori.
 *
 * Run: npx tsx scripts/market-backtest/statewide-vs-poll-check.ts
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

const D = (p: string) => resolve(__dirname, '..', '..', p);
const reg = JSON.parse(readFileSync(D('data/electorate/ca-county-registration-2026.json'), 'utf8')) as Record<string, { demPct: number; repPct: number }>;
const gov = JSON.parse(readFileSync(D('data/benchmarks/ca-gov-primary-2026-by-county.json'), 'utf8')).counties as Record<string, Record<string, number>>;
const feats = JSON.parse(readFileSync(D('data/candidates/gov-2026-features.json'), 'utf8')).candidates as Record<string, any>;
const demo = JSON.parse(readFileSync(D('data/electorate/ca-county-demographics-2026.json'), 'utf8')) as Record<string, { income: number; bachelorPct: number }>;
const poll = JSON.parse(readFileSync(D('data/candidates/gov-2026-polls.json'), 'utf8')).pollShare as Record<string, number>;

const CANDS = Object.keys(feats);
const pollTot = CANDS.reduce((s, c) => s + (poll[c] || 0.001), 0);
const alpha0: Record<string, number> = {}; for (const c of CANDS) alpha0[c] = Math.log((poll[c] || 0.001) / pollTot);

type Row = { county: string; repPct: number; demPct: number; inc: number; bach: number; turnout: number; shares: Record<string, number> };
const raw: Row[] = [];
for (const county of Object.keys(gov)) {
  if (!reg[county] || !demo[county]) continue;
  const v = gov[county]; const tot = Object.values(v).reduce((x, y) => x + y, 0); if (tot < 1) continue;
  const shares: Record<string, number> = {}; for (const c of CANDS) shares[c] = (v[c] || 0) / tot;
  raw.push({ county, repPct: reg[county].repPct, demPct: reg[county].demPct, inc: demo[county].income, bach: demo[county].bachelorPct, turnout: tot, shares });
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map(x => (x - m) ** 2))); };
const mi = mean(raw.map(r => r.inc)), si = std(raw.map(r => r.inc)), mb = mean(raw.map(r => r.bach)), sb = std(raw.map(r => r.bach));
const mRep = mean(raw.map(r => r.repPct)), mDem = mean(raw.map(r => r.demPct));
const rows = raw.map(r => ({ ...r, zInc: (r.inc - mi) / si, zBach: (r.bach - mb) / sb, dRep: r.repPct - mRep, dDem: r.demPct - mDem }));

// ---- v3-forward model (identical structure) ----
const pool = (r: any, c: string) => feats[c].party === 'R' ? r.dRep : r.dDem;
const homeMatch = (r: any, c: string) => (feats[c].homeCounty && feats[c].homeCounty.toLowerCase() === r.county.toLowerCase()) ? 1 : 0;
const gInc: Record<string, number> = {}, gBach: Record<string, number> = {}; for (const c of CANDS) { gInc[c] = 0; gBach[c] = 0; }
let bPool = 2.0, bHome = 0.5; const L2 = 0.02, LR = 0.5;
const util = (r: any, c: string) => alpha0[c] + bPool * pool(r, c) + bHome * homeMatch(r, c) + gInc[c] * r.zInc + gBach[c] * r.zBach;
function pred(r: any) { const us = CANDS.map(c => util(r, c)); const m = Math.max(...us); const ex = us.map(u => Math.exp(u - m)); const z = ex.reduce((x, y) => x + y, 0); const p: Record<string, number> = {}; CANDS.forEach((c, i) => p[c] = ex[i] / z); return p; }

// fit structural coefficients on ALL counties (best case for the model to move off the poll)
for (let it = 0; it < 6000; it++) {
  const dGi: Record<string, number> = {}, dGb: Record<string, number> = {}; for (const c of CANDS) { dGi[c] = 0; dGb[c] = 0; } let dPool = 0, dHome = 0;
  for (const r of rows) { const p = pred(r); const err: Record<string, number> = {}; for (const c of CANDS) err[c] = p[c] - r.shares[c];
    for (const k of CANDS) { let dU = 0; for (const j of CANDS) dU += 2 * err[j] * p[j] * ((k === j ? 1 : 0) - p[k]); dPool += dU * pool(r, k); dHome += dU * homeMatch(r, k); dGi[k] += dU * r.zInc; dGb[k] += dU * r.zBach; } }
  for (const c of CANDS) { gInc[c] -= LR * (dGi[c] / rows.length + L2 * gInc[c]); gBach[c] -= LR * (dGb[c] / rows.length + L2 * gBach[c]); }
  bPool -= LR * dPool / rows.length; bHome -= LR * dHome / rows.length;
}

// ---- aggregate to statewide ----
const totalTurnout = rows.reduce((s, r) => s + r.turnout, 0);
const stateModel: Record<string, number> = {}; for (const c of CANDS) stateModel[c] = 0;
for (const r of rows) { const p = pred(r); for (const c of CANDS) stateModel[c] += r.turnout * p[c]; }
for (const c of CANDS) stateModel[c] /= totalTurnout;

const statePoll: Record<string, number> = {}; for (const c of CANDS) statePoll[c] = (poll[c] || 0.001) / pollTot;
const stateActual: Record<string, number> = {}; for (const c of CANDS) stateActual[c] = 0;
for (const r of rows) for (const c of CANDS) stateActual[c] += r.turnout * r.shares[c];
for (const c of CANDS) stateActual[c] /= totalTurnout;

// ---- report ----
const pct = (x: number) => (100 * x).toFixed(1).padStart(5);
const ordered = [...CANDS].sort((a, b) => stateActual[b] - stateActual[a]);
console.log('\n== STATEWIDE forecast vs seed poll vs certified actual (turnout-weighted, 58 counties) ==\n');
console.log('  candidate            model   poll  actual  | model−poll  model−actual');
let sumAbsModelPoll = 0, sumAbsModelActual = 0;
for (const c of ordered) {
  const dMP = 100 * (stateModel[c] - statePoll[c]);
  const dMA = 100 * (stateModel[c] - stateActual[c]);
  sumAbsModelPoll += Math.abs(dMP); sumAbsModelActual += Math.abs(dMA);
  console.log(`  ${c.padEnd(20)} ${pct(stateModel[c])} ${pct(statePoll[c])} ${pct(stateActual[c])}  |  ${dMP >= 0 ? '+' : ''}${dMP.toFixed(2).padStart(5)}pp    ${dMA >= 0 ? '+' : ''}${dMA.toFixed(2).padStart(5)}pp`);
}
let sumAbsPollActual = 0;
for (const c of CANDS) sumAbsPollActual += Math.abs(100 * (statePoll[c] - stateActual[c]));
console.log(`\n  mean |model − poll|   across candidates: ${(sumAbsModelPoll / CANDS.length).toFixed(2)}pp   (does the structure move the topline off the poll?)`);
console.log(`  mean |model − actual| across candidates: ${(sumAbsModelActual / CANDS.length).toFixed(2)}pp   (how far the MODEL topline is from truth)`);
console.log(`  mean |poll  − actual| across candidates: ${(sumAbsPollActual / CANDS.length).toFixed(2)}pp   (how far the RAW POLL is from truth — the bar)`);
console.log(`  → structure ${sumAbsModelActual < sumAbsPollActual ? 'IMPROVES' : 'WORSENS'} the topline vs the raw poll.`);

// top-two ordering: does the model change WHO the poll says makes the runoff?
const top2 = (s: Record<string, number>) => [...CANDS].sort((a, b) => s[b] - s[a]).slice(0, 2);
const t2model = top2(stateModel), t2poll = top2(statePoll), t2actual = top2(stateActual);
console.log(`\n  top-two  model:  ${t2model.join(' , ')}`);
console.log(`  top-two  poll:   ${t2poll.join(' , ')}`);
console.log(`  top-two  actual: ${t2actual.join(' , ')}`);
const sameOrder = t2model[0] === t2poll[0] && t2model[1] === t2poll[1];
console.log(`\n  VERDICT: model top-two ${sameOrder ? 'IDENTICAL to' : 'DIFFERS from'} poll top-two.`);
console.log(`  → On a statewide binary market, Layer-1 ${sameOrder ? 'says what the poll says (no edge beyond the poll)' : 'DIVERGES from the poll — reopen the question'}.\n`);
