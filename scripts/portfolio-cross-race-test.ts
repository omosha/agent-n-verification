#!/usr/bin/env npx tsx
/**
 * portfolio-cross-race-test.ts — does the STRUCTURE generalize, or was 1.52pp governor-specific?
 *
 * Layer-1 (statistics-own-the-vote) generalization test. Candidate FIXED EFFECTS can't transfer (different
 * people each race), so we transfer only the GENERIC PARTISAN STRUCTURE learned on the governor race:
 *   - bPool: how a candidate's county share deviates from their statewide share with that county's
 *            party-registration deviation (D candidate rises where Dem-reg is high; R where Rep-reg is high)
 *   - per-party demographic slopes (incD/incR, bachD/bachR): how D vs R shares bend with county income/education
 * Fit those 5 numbers on GOVERNOR (all 58 counties). Then, COLD, apply them to three unseen races —
 * Insurance Commissioner, Treasurer, Superintendent — anchoring each candidate's appeal to that race's OWN
 * certified statewide share (no county outcome touches appeal; the structure does all the county bending).
 * Score held-out county MAE vs the NAIVE baseline (apply statewide share to every county — zero structure).
 *
 * If structure beats naive on races it never saw → the partisan structure is real and transfers (moat earned).
 * If it ties/loses → the transferable signal is thin; within-party geography needs per-candidate info (ceiling).
 * Minor-party / unknown-lean candidates carry NEUTRAL structure (flat = statewide everywhere) — flagged.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

const D = (p: string) => resolve(__dirname, '..', p);
const reg = JSON.parse(readFileSync(D('data/electorate/ca-county-registration-2026.json'), 'utf8')) as Record<string, { demPct: number; repPct: number }>;
const demo = JSON.parse(readFileSync(D('data/electorate/ca-county-demographics-2026.json'), 'utf8')) as Record<string, { income: number; bachelorPct: number }>;
const govFeat = JSON.parse(readFileSync(D('data/candidates/gov-2026-features.json'), 'utf8')).candidates as Record<string, { party: string }>;
const govBy = JSON.parse(readFileSync(D('data/benchmarks/ca-gov-primary-2026-by-county.json'), 'utf8'));

// party maps for the three test races (D/R drive structure; everything else = neutral/flat, flagged)
const PARTY: Record<string, Record<string, string>> = {
  'insurance-comm': {
    'Ben Allen': 'D', 'Steven Craig Bradford': 'D', 'Jane Kim': 'D', 'Patrick Wolff': 'D',
    'Eric Thor Aarnio': 'R', 'Merritt Farren': 'R', 'Robert P Howell': 'R', 'Stacy A. Korsgaden': 'R', 'Sean Lee': 'R',
    'Keith W. Davis': 'X', 'Eduardo "Lalo" Vargas': 'X',
  },
  'treasurer': {
    'Anna M. Caballero': 'D', 'Eleni Kounalakis': 'D', 'Tony Vazquez': 'D',
    'Jennifer Hawks': 'R', 'David Serpa': 'R', 'Glenn Turner': 'X',
  },
  'superintendent': { // NONPARTISAN — lean only where publicly known; unknown = neutral (weaker test, flagged)
    'Sonja Shaw': 'R', 'Richard Barrera': 'D', 'Anthony Rendon': 'D', 'Al Muratsuchi': 'D', 'Josh Newman': 'D',
    'Wendy Castaneda Leal': 'X', 'Nichelle Henderson': 'X', 'Frank Lara': 'X', 'Ainye Long': 'X', 'Gus Mattammal': 'X',
  },
};

// shared county frame (registration + demographics + z-scores + reg deviations)
const counties = Object.keys(govBy.counties).filter(c => reg[c] && demo[c]);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map(x => (x - m) ** 2))); };
const mi = mean(counties.map(c => demo[c].income)), si = std(counties.map(c => demo[c].income));
const mb = mean(counties.map(c => demo[c].bachelorPct)), sb = std(counties.map(c => demo[c].bachelorPct));
const mDem = mean(counties.map(c => reg[c].demPct)), mRep = mean(counties.map(c => reg[c].repPct));
type Frame = { zInc: number; zBach: number; dDem: number; dRep: number };
const frame: Record<string, Frame> = {};
for (const c of counties) frame[c] = { zInc: (demo[c].income - mi) / si, zBach: (demo[c].bachelorPct - mb) / sb, dDem: reg[c].demPct - mDem, dRep: reg[c].repPct - mRep };

// structural params (the ONLY things that transfer)
let bPool = 2.0, incD = 0, incR = 0, bachD = 0, bachR = 0;
const poolDev = (f: Frame, party: string) => party === 'R' ? f.dRep : party === 'D' ? f.dDem : 0;
const demoAdj = (f: Frame, party: string) => party === 'D' ? incD * f.zInc + bachD * f.zBach : party === 'R' ? incR * f.zInc + bachR * f.zBach : 0;
const structAdj = (f: Frame, party: string) => bPool * poolDev(f, party) + demoAdj(f, party);

function sharesFor(cands: string[], alpha0: Record<string, number>, party: Record<string, string>, f: Frame) {
  const us = cands.map(c => alpha0[c] + structAdj(f, party[c]));
  const m = Math.max(...us); const ex = us.map(u => Math.exp(u - m)); const z = ex.reduce((a, b) => a + b, 0);
  const p: Record<string, number> = {}; cands.forEach((c, i) => p[c] = ex[i] / z); return p;
}

// ---- FIT on GOVERNOR (all 58 counties) ----
const govCands = Object.keys(govFeat);
const govParty: Record<string, string> = {}; for (const c of govCands) govParty[c] = govFeat[c].party;
const govTot = govCands.reduce((s, c) => s + govBy.summedTotals[c], 0);
const govAlpha: Record<string, number> = {}; for (const c of govCands) govAlpha[c] = Math.log(govBy.summedTotals[c] / govTot);
const govRows = counties.map(c => {
  const v = govBy.counties[c]; const tot = govCands.reduce((s, cc) => s + (v[cc] || 0), 0);
  const sh: Record<string, number> = {}; for (const cc of govCands) sh[cc] = tot > 0 ? (v[cc] || 0) / tot : 0;
  return { c, f: frame[c], sh };
});
const LR = 0.5;
for (let it = 0; it < 6000; it++) {
  let dPool = 0, dIncD = 0, dIncR = 0, dBachD = 0, dBachR = 0;
  for (const r of govRows) {
    const p = sharesFor(govCands, govAlpha, govParty, r.f);
    const err: Record<string, number> = {}; for (const c of govCands) err[c] = p[c] - r.sh[c];
    for (const k of govCands) {
      let dU = 0; for (const j of govCands) dU += 2 * err[j] * p[j] * ((k === j ? 1 : 0) - p[k]);
      dPool += dU * poolDev(r.f, govParty[k]);
      if (govParty[k] === 'D') { dIncD += dU * r.f.zInc; dBachD += dU * r.f.zBach; }
      else if (govParty[k] === 'R') { dIncR += dU * r.f.zInc; dBachR += dU * r.f.zBach; }
    }
  }
  const n = govRows.length;
  bPool -= LR * dPool / n; incD -= LR * dIncD / n; incR -= LR * dIncR / n; bachD -= LR * dBachD / n; bachR -= LR * dBachR / n;
}
console.log(`\n  ── STRUCTURE fit on GOVERNOR (58 counties) ──`);
console.log(`     bPool ${bPool.toFixed(3)}  |  D: inc ${incD.toFixed(3)} bach ${bachD.toFixed(3)}   R: inc ${incR.toFixed(3)} bach ${bachR.toFixed(3)}`);

// ---- TEST cold on each unseen race ----
function testRace(key: string, file: string) {
  const by = JSON.parse(readFileSync(D(`data/benchmarks/${file}`), 'utf8'));
  const cands = Object.keys(by.summedTotals);
  const party = PARTY[key]; for (const c of cands) if (!party[c]) party[c] = 'X';
  const tot = cands.reduce((s, c) => s + by.summedTotals[c], 0);
  const alpha0: Record<string, number> = {}; for (const c of cands) alpha0[c] = Math.log((by.summedTotals[c] || 1) / tot);
  const naive: Record<string, number> = {}; for (const c of cands) naive[c] = by.summedTotals[c] / tot;
  let mStruct = 0, mNaive = 0, n = 0;
  for (const c of counties) {
    const v = by.counties[c]; if (!v) continue;
    const ctot = cands.reduce((s, cc) => s + (v[cc] || 0), 0); if (ctot <= 0) continue;
    const pStruct = sharesFor(cands, alpha0, party, frame[c]);
    for (const cc of cands) { const actual = (v[cc] || 0) / ctot; mStruct += Math.abs(pStruct[cc] - actual); mNaive += Math.abs(naive[cc] - actual); n++; }
  }
  const nD = cands.filter(c => party[c] === 'D').length, nR = cands.filter(c => party[c] === 'R').length, nX = cands.filter(c => party[c] === 'X').length;
  const struct = mStruct / n * 100, nv = mNaive / n * 100;
  const verdict = struct < nv ? `STRUCTURE HELPS  (−${(nv - struct).toFixed(2)}pp)` : `no gain (+${(struct - nv).toFixed(2)}pp)`;
  console.log(`\n  ${key}  (${cands.length} cands: ${nD}D ${nR}R ${nX} neutral)`);
  console.log(`     structural MAE ${struct.toFixed(2)}pp   |   naive (statewide-everywhere) ${nv.toFixed(2)}pp   →  ${verdict}`);
  return { key, struct, naive: nv };
}

console.log(`\n  ══ COLD cross-race test (structure from governor, appeal from each race's own statewide share) ══`);
const results = [
  testRace('insurance-comm', 'insurance-comm-2026-by-county.json'),
  testRace('treasurer', 'treasurer-2026-by-county.json'),
  testRace('superintendent', 'superintendent-2026-by-county.json'),
];
const avgS = mean(results.map(r => r.struct)), avgN = mean(results.map(r => r.naive));
console.log(`\n  ── portfolio average across 3 unseen races ──`);
console.log(`     structural ${avgS.toFixed(2)}pp   vs   naive ${avgN.toFixed(2)}pp   (governor held-out was 1.52pp)`);
console.log(`     ${avgS < avgN ? `structure generalizes: −${(avgN - avgS).toFixed(2)}pp over naive on races it never saw` : 'structure did NOT beat naive out-of-race — ceiling found'}\n`);
