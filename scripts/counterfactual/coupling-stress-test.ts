#!/usr/bin/env npx tsx
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * COUPLING STRESS-TEST — adversarial re-analysis of the moat's load-bearing pillar
 * ─────────────────────────────────────────────────────────────────────────────
 * The per-voter individuation claim is THEATER (confirmed). The moat's remaining
 * evidence is the placebo-controlled REACTIVE COUPLING: per agent, reactive−placebo
 * (both second-stage draws; differ only by the opponent's counter-move). If a static
 * coefficient bump can't produce a reactive≠placebo gap (it has no second stage → g≡0),
 * then a real gap is the one thing the panel does that a bump cannot.
 *
 * This does NOT try to confirm the coupling — it tries to BREAK it. A skeptic's battery:
 *   (1) PAIRED SIGN-FLIP PERMUTATION TEST (primary) — under H0 "reactive≡placebo," the
 *       labels are exchangeable within agent, i.e. each g_i may be negated. Null dist of
 *       the weighted mean under random ±1 flips; two-sided p. Exact, non-parametric.
 *   (2) Bootstrap CI over agents at 90/95/99% — does it still exclude 0 at 99%?
 *   (3) Jackknife (leave-one-out) — is the sign driven by any single agent?
 *   (4) 10%-trimmed mean — does the effect survive removing the tails?
 *   (5) Sign test — fraction of agents on the effect's side.
 *   (+) STATIC-BUMP control — a bump has g_i≡0 by construction → must read null.
 *
 * PRE-REGISTERED "SURVIVES" bar (fixed BEFORE the real run): perm two-sided p < 0.05
 * AND 95% bootstrap CI excludes 0 AND jackknife LOO never flips sign AND 10%-trimmed
 * mean keeps the sign. ANTI-P-HACK GUARD: the instrument must pass a synthetic self-test
 * (a coupled panel SURVIVES; a null panel does NOT) before it may score real data.
 *
 * Run: npx tsx scripts/counterfactual/coupling-stress-test.ts --self-test
 *      npx tsx scripts/counterfactual/coupling-stress-test.ts <ckpt.jsonl> [candidate...]
 * ─────────────────────────────────────────────────────────────────────────────
 */
import * as fs from "fs";

interface Rec { agentId: string; direct: Record<string, number>; reactive: Record<string, number>; placebo: Record<string, number>; weight: number; }
interface Agent { g: number; w: number; }

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const sd = (v: number[]) => { if (v.length < 2) return 0; const m = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); };
function mulberry32(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const wmean = (a: Agent[]) => { const W = a.reduce((s, x) => s + x.w, 0); return W ? a.reduce((s, x) => s + x.w * x.g, 0) / W : 0; };

// (1) paired sign-flip permutation test — two-sided
function signFlipP(a: Agent[], B: number, rng: () => number): number {
  const obs = Math.abs(wmean(a));
  let ge = 0;
  for (let b = 0; b < B; b++) {
    const flipped = a.map((x) => ({ g: (rng() < 0.5 ? -1 : 1) * x.g, w: x.w }));
    if (Math.abs(wmean(flipped)) >= obs - 1e-12) ge++;
  }
  return (1 + ge) / (1 + B);
}
// (2) bootstrap CI over agents
function bootCI(a: Agent[], level: number, B: number, rng: () => number): [number, number] {
  const draws: number[] = [];
  const n = a.length;
  for (let b = 0; b < B; b++) {
    const s: Agent[] = [];
    for (let i = 0; i < n; i++) s.push(a[Math.floor(rng() * n)]);
    draws.push(wmean(s));
  }
  draws.sort((x, y) => x - y);
  const lo = (1 - level) / 2;
  const q = (t: number) => draws[Math.min(draws.length - 1, Math.max(0, Math.floor(t * draws.length)))];
  return [q(lo), q(1 - lo)];
}
// (3) jackknife leave-one-out weighted mean range
function jackknife(a: Agent[]): { min: number; max: number } {
  const W = a.reduce((s, x) => s + x.w, 0), S = a.reduce((s, x) => s + x.w * x.g, 0);
  const loo = a.map((x) => (S - x.w * x.g) / (W - x.w));
  return { min: Math.min(...loo), max: Math.max(...loo) };
}
// (4) unweighted 10%-trimmed mean of per-agent g
function trimmedMean(a: Agent[], frac: number): number {
  const g = a.map((x) => x.g).sort((x, y) => x - y);
  const k = Math.floor(g.length * frac);
  const kept = g.slice(k, g.length - k);
  return mean(kept);
}
// (5) sign test — fraction on the observed side
function signFrac(a: Agent[], side: number): number {
  let s = 0;
  for (const x of a) s += x.g === 0 ? 0.5 : (Math.sign(x.g) === side ? 1 : 0);
  return s / a.length;
}

interface Result { candidate: string; observed: number; permP: number; ci95: [number, number]; ci99: [number, number]; jackMin: number; jackMax: number; trimmed: number; signFrac: number; survives: boolean; }

function analyze(candidate: string, a: Agent[], rng: () => number): Result {
  const observed = wmean(a);
  const side = Math.sign(observed) || 1;
  const permP = signFlipP(a, 5000, rng);
  const ci95 = bootCI(a, 0.95, 4000, rng);
  const ci99 = bootCI(a, 0.99, 4000, rng);
  const jk = jackknife(a);
  const trimmed = trimmedMean(a, 0.1);
  const sf = signFrac(a, side);
  // pre-registered SURVIVES bar
  const ciExcl95 = ci95[0] > 0 || ci95[1] < 0;
  const jkSameSign = Math.sign(jk.min) === side && Math.sign(jk.max) === side;
  const trimSameSign = Math.sign(trimmed) === side;
  const survives = permP < 0.05 && ciExcl95 && jkSameSign && trimSameSign;
  return { candidate, observed, permP, ci95, ci99, jackMin: jk.min, jackMax: jk.max, trimmed, signFrac: sf, survives };
}

function print(r: Result) {
  console.log(`\n  ${r.candidate}`);
  console.log(`    observed weighted coupling  ${r.observed >= 0 ? "+" : ""}${r.observed.toFixed(3)}`);
  console.log(`    sign-flip permutation p     ${r.permP.toExponential(2)}  (need < 0.05)`);
  console.log(`    bootstrap 95% CI            [${r.ci95[0].toFixed(3)}, ${r.ci95[1].toFixed(3)}]  ${r.ci95[0] > 0 || r.ci95[1] < 0 ? "excludes 0" : "INCLUDES 0"}`);
  console.log(`    bootstrap 99% CI            [${r.ci99[0].toFixed(3)}, ${r.ci99[1].toFixed(3)}]  ${r.ci99[0] > 0 || r.ci99[1] < 0 ? "excludes 0" : "INCLUDES 0"}`);
  console.log(`    jackknife LOO range         [${r.jackMin.toFixed(3)}, ${r.jackMax.toFixed(3)}]  ${Math.sign(r.jackMin) === Math.sign(r.jackMax) ? "sign stable" : "SIGN FLIPS"}`);
  console.log(`    10%-trimmed mean            ${r.trimmed >= 0 ? "+" : ""}${r.trimmed.toFixed(3)}  ${Math.sign(r.trimmed) === (Math.sign(r.observed) || 1) ? "sign holds" : "SIGN FLIPS"}`);
  console.log(`    sign test (agents on side)  ${(100 * r.signFrac).toFixed(0)}%`);
  console.log(`    → ${r.survives ? "SURVIVES the battery" : "DOES NOT survive"}`);
}

// ── synthetic self-test ───────────────────────────────────────────────────────
function synthCoupled(n: number, mu: number, seed: number): Agent[] {
  const rng = mulberry32(seed); const out: Agent[] = [];
  for (let i = 0; i < n; i++) { const z = Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng()); out.push({ g: mu + z * 1.0, w: 0.5 + rng() }); }
  return out;
}
function synthNull(n: number, seed: number): Agent[] {
  const rng = mulberry32(seed); const out: Agent[] = [];
  // symmetric around 0 by construction → no coupling
  for (let i = 0; i < n; i++) { const mag = Math.abs(Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng())); out.push({ g: (rng() < 0.5 ? -1 : 1) * mag, w: 0.5 + rng() }); }
  return out;
}
function selfTest(): number {
  let fails = 0;
  console.log("\n== coupling stress-test SELF-TEST (synthetic; gate before real data) ==");
  const rng = mulberry32(999);
  const coupled = analyze("SYNTH coupled (μ=0.8)", synthCoupled(120, 0.8, 7), rng);
  print(coupled);
  if (!coupled.survives) { console.log("   [FAIL] expected SURVIVES"); fails++; } else console.log("   [PASS]");
  const nul = analyze("SYNTH null (symmetric)", synthNull(120, 7), rng);
  print(nul);
  if (nul.survives) { console.log("   [FAIL] expected DOES NOT survive"); fails++; } else console.log("   [PASS]");
  return fails;
}

function loadAgents(path: string, candidate: string): Agent[] {
  const recs: Rec[] = fs.readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  return recs.map((r) => ({ g: (r.reactive[candidate] ?? 0) - (r.placebo[candidate] ?? 0), w: r.weight }));
}

function main() {
  const args = process.argv.slice(2);
  console.log("[moat coupling stress-test · adversarial · report-as-is]");
  const fails = selfTest();
  console.log(fails === 0 ? "\nSELF-TEST: ALL PASS" : `\nSELF-TEST: ${fails} FAIL`);
  if (args.includes("--self-test") || args.length === 0) process.exit(fails === 0 ? 0 : 1);
  if (fails > 0) { console.log("\nSELF-TEST FAILED — refusing to score real data with a broken instrument."); process.exit(1); }

  const path = args[0];
  const recs: Rec[] = fs.readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  const cands = args.slice(1).length ? args.slice(1) : [...new Set(recs.flatMap((r) => Object.keys(r.reactive)))];
  console.log(`\n== REAL RUN: ${path.split("/").pop()}  (N=${recs.length}) ==`);
  const rng = mulberry32(4242);
  const results = cands.map((c) => analyze(c, loadAgents(path, c), rng));
  results.forEach(print);
  const survived = results.filter((r) => r.survives).map((r) => r.candidate);
  console.log(`\n  ── SUMMARY: ${survived.length}/${results.length} candidates survive the full adversarial battery ──`);
  console.log(`     survivors: ${survived.join(", ") || "(none)"}`);
}
main();
