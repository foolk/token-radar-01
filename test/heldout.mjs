// Held-out check for the token radar's size tiers.
//
// The snapshot's live-token protocols are the held-out set: run the model over the
// protocols that already have a token and compare its implied value with their real
// market cap. A model that is any good should land near a ratio of 1, in every TVL
// tier, not just on average.
//
// Usage:
//   node test/heldout.mjs --input ../token-radar-01-kit/input/snapshot.json
//
// Node 22+, standard library only. It reads the snapshot, nothing else.

import { readFileSync } from 'node:fs';
import { buildBoard, impliedValue, parseSnapshot, MODEL } from '../lib/model.ts';

/** --name <value> out of the arguments, or the fallback. */
function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1];
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const input = arg('input', '/input/snapshot.json');
const snapshot = parseSnapshot(readFileSync(input, 'utf8'));

/** Radar-2's tiers, for the before/after comparison: the model before the fit. */
const RADAR2 = {
  size_tiers: [
    { min_tvl_usd: 5_000_000_000, multiple: 0.15 },
    { min_tvl_usd: 1_000_000_000, multiple: 0.2 },
    { min_tvl_usd: 500_000_000, multiple: 0.27 },
    { min_tvl_usd: 100_000_000, multiple: 0.32 },
    { min_tvl_usd: 0, multiple: 0.4 },
  ],
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** A name ending in a release is a pool of another protocol, not a protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product of a traded token. */
const EXCLUDED = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** The TVL tiers the table is cut by, with the label each row prints under. */
const TIERS = [
  { label: 'under $100M', min: 0, max: 100_000_000 },
  { label: '$100M-$500M', min: 100_000_000, max: 500_000_000 },
  { label: '$500M-$1B', min: 500_000_000, max: 1_000_000_000 },
  { label: '$1B-$5B', min: 1_000_000_000, max: 5_000_000_000 },
  { label: '$5B and over', min: 5_000_000_000, max: Number.POSITIVE_INFINITY },
];

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const logError = (rows) => mean(rows.map((r) => Math.abs(Math.log(r.ratio))));
const within = (rows, lo, hi) => rows.filter((r) => r.ratio >= lo && r.ratio <= hi).length / rows.length;

/** One protocol scored by one model: its implied value over its real market cap. */
function score(p, model) {
  const { implied } = impliedValue(p, snapshot.as_of, model);
  return { slug: p.slug, name: p.name, category: p.category, tvl: p.tvl_usd, mcap: p.mcap_usd, implied, ratio: implied / p.mcap_usd };
}

/** The held-out set: live-token protocols with a positive market cap, no CEX. */
const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX');

/** The clean set: the same, minus versioned pools, wrapped/staked/bridged products. */
const clean = live.filter((p) => !VERSIONED.test(p.name) && !EXCLUDED.has(p.category) && !/\b(wrapped|staked|staking)\b/i.test(p.name));

/** Print one set's table: per-tier median ratios for both models, then the totals. */
function report(title, set) {
  console.log(`\n${title} (n=${set.length})`);
  console.log('TVL tier      n   radar-2 median   radar-3 median   observed mcap/TVL median');
  for (const t of TIERS) {
    const inTier = set.filter((p) => p.tvl_usd >= t.min && p.tvl_usd < t.max);
    if (inTier.length === 0) continue;
    const r2 = inTier.map((p) => score(p, RADAR2));
    const r3 = inTier.map((p) => score(p, MODEL));
    const obs = median(inTier.map((p) => p.mcap_usd / p.tvl_usd));
    console.log(
      `${t.label.padEnd(13)} ${String(inTier.length).padStart(3)}   ${median(r2.map((r) => r.ratio)).toFixed(2).padStart(10)}   ${median(r3.map((r) => r.ratio)).toFixed(2).padStart(10)}   ${obs.toFixed(3)}`,
    );
  }
  const r2 = set.map((p) => score(p, RADAR2));
  const r3 = set.map((p) => score(p, MODEL));
  console.log(`overall median ratio: radar-2 ${median(r2.map((r) => r.ratio)).toFixed(2)}, radar-3 ${median(r3.map((r) => r.ratio)).toFixed(2)}`);
  console.log(`log error (mean |log ratio|): radar-2 ${logError(r2).toFixed(3)}, radar-3 ${logError(r3).toFixed(3)}`);
  console.log(`within 0.33x-3x: radar-2 ${(within(r2, 1 / 3, 3) * 100).toFixed(0)}%, radar-3 ${(within(r3, 1 / 3, 3) * 100).toFixed(0)}%`);
  return r3;
}

const r3live = report('Live-token protocols', live);
report('Clean live-token protocols', clean);

console.log('\nLargest over-predictions under radar-3 (implied far above market cap):');
for (const r of [...r3live].sort((a, b) => b.ratio - a.ratio).slice(0, 5)) {
  console.log(`  ${r.slug}  TVL $${(r.tvl / 1e6).toFixed(0)}M  mcap $${(r.mcap / 1e6).toFixed(1)}M  ratio ${r.ratio.toFixed(2)}  ${r.category}`);
}
console.log('Largest under-predictions under radar-3 (implied far below market cap):');
for (const r of [...r3live].sort((a, b) => a.ratio - b.ratio).slice(0, 5)) {
  console.log(`  ${r.slug}  TVL $${(r.tvl / 1e6).toFixed(0)}M  mcap $${(r.mcap / 1e6).toFixed(1)}M  ratio ${r.ratio.toFixed(2)}  ${r.category}`);
}

/** Median ratio by category on the clean set, for categories with at least 5 rows. */
console.log('\nMedian ratio by category (clean set, n>=5):');
const byCategory = new Map();
for (const p of clean) {
  const r = score(p, MODEL);
  if (!byCategory.has(p.category)) byCategory.set(p.category, []);
  byCategory.get(p.category).push(r.ratio);
}
for (const [category, ratios] of [...byCategory.entries()].sort((a, b) => b[1].length - a[1].length)) {
  if (ratios.length < 5) continue;
  console.log(`  ${String(category).padEnd(28)} n=${String(ratios.length).padStart(2)}  median ratio ${median(ratios).toFixed(2)}  within 0.33x-3x ${(within(ratios.map((x) => ({ ratio: x })), 1 / 3, 3) * 100).toFixed(0)}%`);
}

/** What the board's top 10 would be under each model, for the same snapshot. */
console.log('\nTop 10 of the ranked board under each model:');
const top2 = buildBoard(snapshot, RADAR2).slice(0, 10);
const top3 = buildBoard(snapshot, MODEL).slice(0, 10);
console.log('  radar-2: ' + top2.map((r) => `${r.rank}. ${r.slug} $${(r.implied_value_usd / 1e6).toFixed(1)}M`).join(' | '));
console.log('  radar-3: ' + top3.map((r) => `${r.rank}. ${r.slug} $${(r.implied_value_usd / 1e6).toFixed(1)}M`).join(' | '));
const moved = top3.filter((r) => !top2.some((s) => s.slug === r.slug)).map((r) => r.slug);
console.log(`  new in the radar-3 top 10: ${moved.length ? moved.join(', ') : 'none'}`);

console.log('\nNote: TVL alone is a weak predictor. The tiers remove a systematic bias by TVL size; they do not claim accuracy.');
