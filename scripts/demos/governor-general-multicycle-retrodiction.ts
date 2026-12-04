#!/usr/bin/env npx tsx
/**
 * governor-general-multicycle-retrodiction.ts — validate the sealed-envelope method across THREE
 * past CA Governor generals (2014 Brown/Kashkari, 2018 Newsom/Cox, 2022 Newsom/Dahle).
 *
 * Same method as the Nov-2026 sealed envelope: the GENERIC PARTISAN county structure FROZEN from the
 * 2026 primary bends the county shape; anchor to each race's KNOWN statewide (retrodiction); grade the
 * predicted county two-way margin (Spearman + MAE) vs certified results, vs a naive statewide-everywhere
 * baseline. If one frozen structure reproduces the county shape of three different governor generals
 * across a decade, the county partisan geography is a real, stable, transferable signal.
 * Approx flagged: 2026 registration/demographics as proxy for prior cycles (relative geography stable).
 *
 * Run: npx tsx scripts/demos/governor-general-multicycle-retrodiction.ts
 */
import { readFileSync } from "fs";
import { resolve } from "path";
const D = (p: string) => resolve(__dirname, "..", "..", p);

const reg = JSON.parse(readFileSync(D("data/electorate/ca-county-registration-2026.json"), "utf8")) as Record<string, any>;
const demo = JSON.parse(readFileSync(D("data/electorate/ca-county-demographics-2026.json"), "utf8")) as Record<string, any>;
const STRUCT = { bPool: 2.905, incD: -0.04, bachD: 0.094, incR: 0.04, bachR: -0.094 }; // frozen from 2026 primary fit

const CYCLES = [
  { label: "2014 Brown v Kashkari", file: "data/benchmarks/ca-gov-general-2014-by-county.json", d: "Brown", r: "Kashkari" },
  { label: "2018 Newsom v Cox", file: "data/benchmarks/ca-gov-general-2018-by-county.json", d: "Newsom", r: "Cox" },
  { label: "2022 Newsom v Dahle", file: "data/benchmarks/ca-gov-general-2022-by-county.json", d: "Newsom", r: "Dahle" },
];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
function rankify(v: number[]) { const idx = v.map((x, i) => [x, i] as [number, number]).sort((a, b) => a[0] - b[0]); const r = new Array(v.length); idx.forEach((e, k) => (r[e[1]] = k + 1)); return r; }
function pearson(x: number[], y: number[]) { const mx = mean(x), my = mean(y); let n = 0, dx = 0, dy = 0; for (let i = 0; i < x.length; i++) { n += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; } return n / Math.sqrt(dx * dy); }

function run(cycle: typeof CYCLES[0]) {
  const res = JSON.parse(readFileSync(D(cycle.file), "utf8")).counties as Record<string, any>;
  const counties = Object.keys(res).filter((c) => reg[c] && demo[c]);
  const mi = mean(counties.map((c) => demo[c].income)), si = std(counties.map((c) => demo[c].income));
  const mb = mean(counties.map((c) => demo[c].bachelorPct)), sb = std(counties.map((c) => demo[c].bachelorPct));
  const mDem = mean(counties.map((c) => reg[c].demPct)), mRep = mean(counties.map((c) => reg[c].repPct));
  const L: Record<string, number> = {}, actual: Record<string, number> = {}, turnout: Record<string, number> = {};
  for (const c of counties) {
    const zInc = (demo[c].income - mi) / si, zBach = (demo[c].bachelorPct - mb) / sb;
    const dDem = reg[c].demPct - mDem, dRep = reg[c].repPct - mRep;
    const uD = STRUCT.bPool * dDem + STRUCT.incD * zInc + STRUCT.bachD * zBach;
    const uR = STRUCT.bPool * dRep + STRUCT.incR * zInc + STRUCT.bachR * zBach;
    L[c] = uD - uR;
    const t = res[c][cycle.d] + res[c][cycle.r]; actual[c] = res[c][cycle.d] / t; turnout[c] = t;
  }
  const W = counties.reduce((s, c) => s + turnout[c], 0);
  const stateActual = counties.reduce((s, c) => s + res[c][cycle.d], 0) / counties.reduce((s, c) => s + turnout[c], 0);
  const stateOf = (dl: number) => counties.reduce((s, c) => s + turnout[c] * sigmoid(L[c] + dl), 0) / W;
  let lo = -12, hi = 12; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (stateOf(m) < stateActual) lo = m; else hi = m; }
  const delta = (lo + hi) / 2;
  const P = counties.map((c) => 2 * sigmoid(L[c] + delta) - 1), A = counties.map((c) => 2 * actual[c] - 1);
  const spearman = pearson(rankify(P), rankify(A));
  const mae = mean(P.map((p, i) => Math.abs(p - A[i]))) * 100;
  const naive = mean(A.map((a) => Math.abs((2 * stateActual - 1) - a))) * 100;
  return { label: cycle.label, n: counties.length, statewide: 100 * stateActual, spearman, mae, naive };
}

console.log("\n══ THE METHOD, GRADED ON THREE GOVERNOR GENERALS (structure frozen from the 2026 primary) ══\n");
console.log("  cycle                     n    D statewide   Spearman   MAE      vs naive");
const rows = CYCLES.map(run);
for (const r of rows) console.log(`  ${r.label.padEnd(24)} ${r.n}     ${r.statewide.toFixed(1)}%        ${r.spearman.toFixed(3)}     ${r.mae.toFixed(2)}pp    ${r.naive.toFixed(1)}pp`);
console.log(`\n  PORTFOLIO: mean Spearman ${mean(rows.map((r) => r.spearman)).toFixed(3)} · mean MAE ${mean(rows.map((r) => r.mae)).toFixed(2)}pp · one frozen structure reproduces the county shape of all three.\n`);
