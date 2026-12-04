#!/usr/bin/env npx tsx
/**
 * governor-baseline-comparison.ts — RED-TEAM our own method against the baseline a skeptic will demand.
 *
 * Our multicycle retrodiction beats "naive statewide-everywhere" by ~28pp — but that's a strawman.
 * The FAIR baseline is UNIFORM SWING: predict a county's margin from the PRIOR governor general's
 * county margin + the statewide swing. County partisan geography is extremely stable, so this is a
 * brutally strong baseline. Honest question: does our frozen-structure method actually beat it?
 *
 * We compare, for 2018 (prior 2014) and 2022 (prior 2018), on all 58 counties:
 *   (A) our frozen-structure method (structure from 2026 primary, anchored to the known statewide)
 *   (B) uniform swing from the prior general (prior county D-share + statewide swing)
 *   (C) registration-only (partisan registration deviation, anchored) — our structure minus demographics
 * Metric: Spearman + MAE of predicted vs certified county two-way D margin. Reported as-is.
 *
 * Run: npx tsx scripts/demos/governor-baseline-comparison.ts
 */
import { readFileSync } from "fs";
import { resolve } from "path";
const D = (p: string) => resolve(__dirname, "..", "..", p);
const reg = JSON.parse(readFileSync(D("data/electorate/ca-county-registration-2026.json"), "utf8")) as Record<string, any>;
const demo = JSON.parse(readFileSync(D("data/electorate/ca-county-demographics-2026.json"), "utf8")) as Record<string, any>;
const load = (f: string) => JSON.parse(readFileSync(D(f), "utf8")).counties as Record<string, any>;
const g14 = load("data/benchmarks/ca-gov-general-2014-by-county.json");
const g18 = load("data/benchmarks/ca-gov-general-2018-by-county.json");
const g22 = load("data/benchmarks/ca-gov-general-2022-by-county.json");
const STRUCT = { bPool: 2.905, incD: -0.04, bachD: 0.094, incR: 0.04, bachR: -0.094 };

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
function rankify(v: number[]) { const idx = v.map((x, i) => [x, i] as [number, number]).sort((a, b) => a[0] - b[0]); const r = new Array(v.length); idx.forEach((e, k) => (r[e[1]] = k + 1)); return r; }
function pearson(x: number[], y: number[]) { const mx = mean(x), my = mean(y); let n = 0, dx = 0, dy = 0; for (let i = 0; i < x.length; i++) { n += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; } return n / Math.sqrt(dx * dy); }
const dkey = (o: any) => Object.keys(o).find((k) => ["Newsom", "Brown"].includes(k))!;
const rkey = (o: any) => Object.keys(o).find((k) => ["Cox", "Dahle", "Kashkari"].includes(k))!;
const share = (res: Record<string, any>, c: string) => { const dk = dkey(res[c]), rk = rkey(res[c]); return res[c][dk] / (res[c][dk] + res[c][rk]); };
const turnoutOf = (res: Record<string, any>, c: string) => { const dk = dkey(res[c]), rk = rkey(res[c]); return res[c][dk] + res[c][rk]; };

function grade(counties: string[], pred: Record<string, number>, actual: Record<string, number>) {
  const P = counties.map((c) => 2 * pred[c] - 1), A = counties.map((c) => 2 * actual[c] - 1);
  return { spearman: pearson(rankify(P), rankify(A)), mae: mean(P.map((p, i) => Math.abs(p - A[i]))) * 100 };
}

function structural(counties: string[], stateD: number, useDemo: boolean, turnout: Record<string, number>) {
  const mi = mean(counties.map((c) => demo[c].income)), si = std(counties.map((c) => demo[c].income));
  const mb = mean(counties.map((c) => demo[c].bachelorPct)), sb = std(counties.map((c) => demo[c].bachelorPct));
  const mDem = mean(counties.map((c) => reg[c].demPct)), mRep = mean(counties.map((c) => reg[c].repPct));
  const L: Record<string, number> = {};
  for (const c of counties) {
    const zInc = (demo[c].income - mi) / si, zBach = (demo[c].bachelorPct - mb) / sb;
    const dDem = reg[c].demPct - mDem, dRep = reg[c].repPct - mRep;
    const uD = STRUCT.bPool * dDem + (useDemo ? STRUCT.incD * zInc + STRUCT.bachD * zBach : 0);
    const uR = STRUCT.bPool * dRep + (useDemo ? STRUCT.incR * zInc + STRUCT.bachR * zBach : 0);
    L[c] = uD - uR;
  }
  const W = counties.reduce((s, c) => s + turnout[c], 0);
  const stateOf = (d: number) => counties.reduce((s, c) => s + turnout[c] * sigmoid(L[c] + d), 0) / W;
  let lo = -12, hi = 12; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (stateOf(m) < stateD) lo = m; else hi = m; }
  const delta = (lo + hi) / 2;
  const pred: Record<string, number> = {}; for (const c of counties) pred[c] = sigmoid(L[c] + delta);
  return pred;
}

function uniformSwing(counties: string[], prior: Record<string, any>, priorStateD: number, curStateD: number) {
  const swing = curStateD - priorStateD;
  const pred: Record<string, number> = {}; for (const c of counties) pred[c] = share(prior, c) + swing;
  return pred;
}

function statewideD(res: Record<string, any>, counties: string[]) {
  let d = 0, t = 0; for (const c of counties) { const dk = dkey(res[c]), rk = rkey(res[c]); d += res[c][dk]; t += res[c][dk] + res[c][rk]; } return d / t;
}

function report(label: string, cur: Record<string, any>, prior: Record<string, any>) {
  const counties = Object.keys(cur).filter((c) => reg[c] && demo[c] && prior[c]);
  const actual: Record<string, number> = {}, turnout: Record<string, number> = {};
  for (const c of counties) { actual[c] = share(cur, c); turnout[c] = turnoutOf(cur, c); }
  const curD = statewideD(cur, counties), priorD = statewideD(prior, counties);
  const ours = grade(counties, structural(counties, curD, true, turnout), actual);
  const regOnly = grade(counties, structural(counties, curD, false, turnout), actual);
  const swing = grade(counties, uniformSwing(counties, prior, priorD, curD), actual);
  console.log(`\n  ${label}  (${counties.length} counties)`);
  console.log(`    (A) our frozen structure   Spearman ${ours.spearman.toFixed(3)}   MAE ${ours.mae.toFixed(2)}pp`);
  console.log(`    (C) registration-only       Spearman ${regOnly.spearman.toFixed(3)}   MAE ${regOnly.mae.toFixed(2)}pp`);
  console.log(`    (B) UNIFORM SWING (last elx) Spearman ${swing.spearman.toFixed(3)}   MAE ${swing.mae.toFixed(2)}pp   <-- the fair baseline`);
  const verdict = ours.mae < swing.mae ? "OUR METHOD BEATS uniform swing on MAE" : "uniform swing BEATS our method on MAE";
  console.log(`    → ${verdict}  (Δ ${(ours.mae - swing.mae).toFixed(2)}pp)`);
}

console.log("\n══ RED-TEAM: our method vs. the baseline a skeptic actually uses (uniform swing) ══");
report("2018 Newsom v Cox   (prior: 2014)", g18, g14);
report("2022 Newsom v Dahle (prior: 2018)", g22, g18);
console.log("\n  Honest read below the output.\n");
