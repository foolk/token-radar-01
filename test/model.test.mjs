// Unit tests for the radar-3 model in lib/model.ts.
//
// Run: node --test test/model.test.mjs
// Node 22+, standard library only (node:test, node:assert/strict). The tests use
// synthetic protocols, never the sealed snapshot, so they run anywhere.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODEL,
  ageDays,
  boardIssue,
  buildBoard,
  impliedValue,
  isPreToken,
  isRankable,
  isStrictlyRankable,
  parseSnapshot,
  sizeMultiple,
} from '../lib/model.ts';

/** A minimal protocol record, with the fields the test cares about set. */
function protocol(overrides = {}) {
  return {
    slug: 'test-protocol',
    name: 'Test Protocol',
    category: 'Lending',
    chains: ['Ethereum'],
    tvl_usd: 100_000_000,
    change_7d: 0,
    mcap_usd: null,
    listed_at: '2024-01-01',
    gecko_id: null,
    symbol: null,
    ...overrides,
  };
}

const AS_OF = '2026-11-14';

describe('sizeMultiple', () => {
  it('keeps the small tier at 0.40 and falls steeply with size', () => {
    assert.equal(sizeMultiple(1, MODEL), 0.4);
    assert.equal(sizeMultiple(99_999_999, MODEL), 0.4);
    assert.equal(sizeMultiple(100_000_000, MODEL), 0.18);
    assert.equal(sizeMultiple(499_999_999, MODEL), 0.18);
    assert.equal(sizeMultiple(500_000_000, MODEL), 0.08);
    assert.equal(sizeMultiple(1_000_000_000, MODEL), 0.04);
    assert.equal(sizeMultiple(5_000_000_000, MODEL), 0.02);
    assert.equal(sizeMultiple(100_000_000_000, MODEL), 0.02);
  });
  it('never rises with TVL', () => {
    const tvls = [1, 50_000_000, 100_000_000, 300_000_000, 500_000_000, 800_000_000, 1_000_000_000, 3_000_000_000, 5_000_000_000, 50_000_000_000];
    const mults = tvls.map((t) => sizeMultiple(t, MODEL));
    for (let i = 1; i < mults.length; i++) assert.ok(mults[i] <= mults[i - 1], `multiple rises at TVL ${tvls[i]}`);
  });
});

describe('ageDays', () => {
  it('counts whole days from listed_at to as_of, never negative', () => {
    assert.equal(ageDays('2026-11-14', '2026-11-13'), 1);
    assert.equal(ageDays('2026-11-14', '2024-11-14'), 730);
    assert.equal(ageDays('2026-11-14', '2027-01-01'), 0);
    assert.equal(ageDays('2026-11-14', null), null);
    assert.equal(ageDays('2026-11-14', 'not-a-date'), null);
  });
});

describe('impliedValue', () => {
  it('is TVL times the size multiple when growth is flat and age is full', () => {
    const { implied, sizeMult, growthMult, maturityMult } = impliedValue(
      protocol({ tvl_usd: 100_000_000, change_7d: 0, listed_at: '2023-01-01' }),
      AS_OF,
      MODEL,
    );
    assert.equal(sizeMult, 0.18);
    assert.equal(growthMult, 1);
    assert.equal(maturityMult, 1);
    assert.equal(implied, 18_000_000);
  });
  it('clamps growth to -60..120 and weights it by half', () => {
    const up = impliedValue(protocol({ change_7d: 500 }), AS_OF, MODEL);
    assert.equal(up.growthPct, 120);
    assert.equal(up.growthMult, 1.6);
    const down = impliedValue(protocol({ change_7d: -500 }), AS_OF, MODEL);
    assert.equal(down.growthPct, -60);
    assert.equal(down.growthMult, 0.7);
    const none = impliedValue(protocol({ change_7d: null }), AS_OF, MODEL);
    assert.equal(none.growthPct, 0);
    assert.equal(none.growthMult, 1);
  });
  it('gives an unknown age the 365-day maturity, and a young protocol less', () => {
    const unknown = impliedValue(protocol({ listed_at: null }), AS_OF, MODEL);
    assert.equal(unknown.age, null);
    assert.ok(Math.abs(unknown.maturityMult - (0.6 + (365 / 1095) * 0.4)) < 1e-9);
    const young = impliedValue(protocol({ listed_at: '2026-11-01' }), AS_OF, MODEL);
    assert.ok(young.maturityMult < unknown.maturityMult);
  });
  it('is at least 1 even for a tiny, shrinking protocol', () => {
    const { implied } = impliedValue(protocol({ tvl_usd: 1, change_7d: -60 }), AS_OF, MODEL);
    assert.ok(implied >= 1);
  });
  it('values a giant protocol far below a linear multiple of its TVL', () => {
    const giant = impliedValue(protocol({ tvl_usd: 10_000_000_000 }), AS_OF, MODEL);
    const small = impliedValue(protocol({ tvl_usd: 10_000_000 }), AS_OF, MODEL);
    assert.ok(giant.implied / 10_000_000_000 < small.implied / 10_000_000);
    assert.ok(giant.implied < 0.03 * 10_000_000_000);
  });
});

describe('ranking rules', () => {
  it('treats a protocol as pre-token only when it records no token at all', () => {
    assert.equal(isPreToken(protocol()), true);
    assert.equal(isPreToken(protocol({ mcap_usd: 1 })), false);
    assert.equal(isPreToken(protocol({ gecko_id: 'x' })), false);
    assert.equal(isPreToken(protocol({ symbol: 'X' })), false);
  });
  it('keeps wrapped, staked, bridged and exchange products off the board', () => {
    assert.equal(isStrictlyRankable(protocol({ category: 'Bridge' })), false);
    assert.equal(isStrictlyRankable(protocol({ category: 'Liquid Staking' })), false);
    assert.equal(isStrictlyRankable(protocol({ category: 'CEX' })), false);
    assert.equal(isStrictlyRankable(protocol({ name: 'Wrapped Ether' })), false);
    assert.equal(isStrictlyRankable(protocol({ name: 'Binance Staked ETH' })), false);
    assert.equal(isStrictlyRankable(protocol({ name: 'Some Protocol V2' })), false);
    assert.equal(isRankable(protocol({ name: 'Some Protocol V2' })), false);
    assert.equal(isStrictlyRankable(protocol({ category: 'Lending' })), true);
  });
});

describe('buildBoard', () => {
  /** A snapshot with a watchlist protocol, an early one, and a live one. */
  function snapshot() {
    return parseSnapshot(JSON.stringify({
      as_of: '2026-11-14',
      source: 'test',
      floor_usd: 50_000_000,
      protocols: [
        protocol({ slug: 'watch-one', name: 'Watch One', tvl_usd: 80_000_000 }),
        protocol({ slug: 'early-one', name: 'Early One', tvl_usd: 10_000_000 }),
        protocol({ slug: 'live-one', name: 'Live One', tvl_usd: 90_000_000, mcap_usd: 5_000_000, gecko_id: 'live-one', symbol: 'LIVE' }),
        protocol({ slug: 'bridge-one', name: 'Bridge One', category: 'Bridge', tvl_usd: 200_000_000 }),
      ],
      watchlist: ['watch-one'],
    }));
  }
  it('covers the watchlist, adds early rows, and leaves live and bridged rows out', () => {
    const board = buildBoard(snapshot());
    const slugs = board.map((r) => r.slug);
    assert.ok(slugs.includes('watch-one'));
    assert.ok(slugs.includes('early-one'));
    assert.ok(!slugs.includes('live-one'));
    assert.ok(!slugs.includes('bridge-one'));
  });
  it('ranks by implied value, consecutive from 1, with a farm plan per row', () => {
    const board = buildBoard(snapshot());
    assert.deepEqual(board.map((r) => r.rank), [1, 2]);
    assert.ok(board[0].implied_value_usd >= board[1].implied_value_usd);
    for (const row of board) {
      assert.equal(row.token_status, 'pre-token');
      assert.ok(row.farm_steps.length >= 3 && row.farm_steps.length <= 12);
      for (const step of row.farm_steps) assert.ok(step.length >= 20 && step.length <= 600);
    }
    assert.equal(boardIssue(board, snapshot()), null);
  });
});

describe('parseSnapshot', () => {
  it('refuses a snapshot without its shape', () => {
    assert.throws(() => parseSnapshot('not json'), /not JSON/);
    assert.throws(() => parseSnapshot('{"as_of": "2026-11-14"}'), /has no source/);
    assert.throws(() => parseSnapshot(JSON.stringify({ as_of: '14-11-2026', source: 'x', floor_usd: 1, protocols: [], watchlist: [] })), /as_of/);
  });
});
