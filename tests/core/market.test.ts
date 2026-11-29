import { describe, it, expect } from 'vitest';
import { tick } from '../../src/core/tick';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { stepMarket, buyPrice, sellPrice } from '../../src/core/market';
import { config } from '../../src/core/config';
import type { GameState, GoodId } from '../../src/core/state';

const base = config.market.basePrices;
const goods = Object.keys(base) as GoodId[];

function step(s: GameState): GameState {
  return stepMarket(s).state;
}

describe('market', () => {
  it('newGame starts every good at its base price', () => {
    expect(newGame(1).markets.local.prices).toEqual(base);
  });

  it('base prices follow the spec', () => {
    expect(base.spudroot).toBe(config.crops.spudroot.basePrice);
    expect(base['seed:starberry']).toBe(config.crops.starberry.seedCost);
    expect(base.fencePart).toBe(10);
    expect(base.turretKit).toBe(60);
    expect(base.droneKit).toBe(80);
    expect(base.repairKit).toBe(15);
  });

  it.each([7, 8, 9, 10, 11])('seed %i: 1000 steps stay within [0.2x, 3x] base, mean within 25%', (seed) => {
    let s = newGame(seed);
    const sums = new Map<GoodId, number>();
    for (let i = 0; i < 1000; i++) {
      s = step(s);
      for (const g of goods) {
        const p = s.markets.local.prices[g];
        expect(p).toBeGreaterThanOrEqual(0.2 * base[g]);
        expect(p).toBeLessThanOrEqual(3 * base[g]);
        sums.set(g, (sums.get(g) ?? 0) + p);
      }
    }
    for (const g of goods) {
      const mean = (sums.get(g) ?? 0) / 1000;
      expect(Math.abs(mean - base[g]) / base[g]).toBeLessThan(0.25);
    }
  });

  it('final price is clamped to [0.2x, 3x] even under an extreme shock', () => {
    const s = newGame(2);
    const high = { ...s, markets: { local: { ...s.markets.local, prices: { ...s.markets.local.prices, spudroot: base.spudroot * 2.9 } } } };
    const orig = config.market.shocks;
    const chance = config.market.shockChancePerDay;
    (config.market as { shockChancePerDay: number }).shockChancePerDay = 1;
    (config.market as { shocks: typeof orig }).shocks = [{ good: 'spudroot', mult: 5, days: 3, text: 'x' }];
    try {
      for (let i = 0; i < 20; i++) {
        const p = stepMarket({ ...high, rng: i + 1 }).state.markets.local.prices.spudroot;
        expect(p).toBeLessThanOrEqual(3 * base.spudroot);
        expect(p).toBeGreaterThanOrEqual(0.2 * base.spudroot);
      }
    } finally {
      (config.market as { shockChancePerDay: number }).shockChancePerDay = chance;
      (config.market as { shocks: typeof orig }).shocks = orig;
    }
  });

  it('a new shock on the same good replaces, not stacks, the live one', () => {
    const s = newGame(4);
    const live = { ...s, markets: { local: { ...s.markets.local, shocks: [{ good: 'spudroot' as GoodId, mult: 2, daysLeft: 3 }] } } };
    const orig = config.market.shocks;
    const chance = config.market.shockChancePerDay;
    (config.market as { shockChancePerDay: number }).shockChancePerDay = 1;
    (config.market as { shocks: typeof orig }).shocks = [{ good: 'spudroot', mult: 0.6, days: 3, text: 'x' }];
    try {
      const r = stepMarket(live);
      expect(r.state.markets.local.shocks).toEqual([{ good: 'spudroot', mult: 0.6, daysLeft: 3 }]);
      expect(r.events).toHaveLength(1);
    } finally {
      (config.market as { shockChancePerDay: number }).shockChancePerDay = chance;
      (config.market as { shocks: typeof orig }).shocks = orig;
    }
  });

  it('buy fails when the silo is full', () => {
    const s = { ...newGame(1), cash: 100000, silo: { glowgrain: 110 } };
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 1, supplier: 'orbital' })).toEqual({ ok: false, error: 'Silo full' });
  });

  it('buy/sell reject inherited-property goods like "toString"', () => {
    const s = { ...newGame(1), cash: 1000 };
    expect(apply(s, { type: 'buy', good: 'toString' as GoodId, qty: 1, supplier: 'orbital' }).ok).toBe(false);
    expect(apply(s, { type: 'sell', good: 'constructor' as GoodId, qty: 1 }).ok).toBe(false);
  });

  it('same seed gives the same price path and rng', () => {
    const run = () => {
      let s = newGame(99);
      for (let i = 0; i < 50; i++) s = step(s);
      return s;
    };
    expect(run()).toEqual(run());
    expect(run().rng).not.toBe(newGame(99).rng);
  });

  it('does not mutate its input', () => {
    const s = newGame(3);
    const copy = structuredClone(s);
    stepMarket(s);
    expect(s).toEqual(copy);
  });

  it('a shock applies its multiplier for its duration then expires', () => {
    let s = newGame(5);
    s = {
      ...s,
      markets: { local: { ...s.markets.local, shocks: [{ good: 'spudroot', mult: 2, daysLeft: 2 }] } },
    };
    // Shock applied on current price as if already active.
    const prices0 = { ...s.markets.local.prices, spudroot: base.spudroot * 2 };
    s = { ...s, markets: { local: { ...s.markets.local, prices: prices0 } } };
    // Remove the chance of new shocks interfering.
    const orig = config.market.shockChancePerDay;
    (config.market as { shockChancePerDay: number }).shockChancePerDay = 0;
    try {
      const a = step(s);
      expect(a.markets.local.shocks).toEqual([{ good: 'spudroot', mult: 2, daysLeft: 1 }]);
      expect(a.markets.local.prices.spudroot).toBeGreaterThan(base.spudroot * 1.4);
      const b = step(a);
      expect(b.markets.local.shocks).toEqual([]);
      expect(b.markets.local.prices.spudroot).toBeLessThan(base.spudroot * 1.5);
    } finally {
      (config.market as { shockChancePerDay: number }).shockChancePerDay = orig;
    }
  });

  it('shocks occur and emit marketShock events', () => {
    let s = newGame(11);
    let seen = 0;
    for (let i = 0; i < 300; i++) {
      const r = stepMarket(s);
      s = r.state;
      seen += r.events.filter((e) => e.kind === 'marketShock').length;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('buy deducts the quoted total and reserves an order, silo unchanged', () => {
    const s = newGame(1);
    const price = buyPrice(s, 'fencePart');
    const r = apply(s, { type: 'buy', good: 'fencePart', qty: 3, supplier: 'orbital' });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.cash).toBeCloseTo(s.cash - 3 * price, 10);
    expect(r.state.silo.fencePart).toBeUndefined();
    expect(r.state.orders).toHaveLength(1);
    expect(r.state.orders[0]).toMatchObject({ good: 'fencePart', qty: 3, supplier: 'orbital' });
  });

  it('buy fails when cash is short, qty invalid, or good unknown', () => {
    const s = { ...newGame(1), cash: 5 };
    expect(apply(s, { type: 'buy', good: 'turretKit', qty: 1, supplier: 'orbital' }).ok).toBe(false);
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 0, supplier: 'orbital' }).ok).toBe(false);
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 1.5, supplier: 'orbital' }).ok).toBe(false);
    expect(apply(s, { type: 'buy', good: 'nope' as GoodId, qty: 1, supplier: 'orbital' }).ok).toBe(false);
  });

  it('sell fails if holding less than qty, succeeds otherwise', () => {
    const s = newGame(1);
    expect(apply(s, { type: 'sell', good: 'spudroot', qty: 1 }).ok).toBe(false);
    const held = { ...s, silo: { ...s.silo, spudroot: 5 } };
    expect(apply(held, { type: 'sell', good: 'spudroot', qty: 6 }).ok).toBe(false);
    const r = apply(held, { type: 'sell', good: 'spudroot', qty: 2 });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.silo.spudroot).toBe(3);
    expect(r.state.cash).toBeCloseTo(s.cash + 2 * sellPrice(s, 'spudroot'), 10);
  });

  it('spread: buyPrice > price > sellPrice, and buy then sell loses money', () => {
    const s = newGame(1);
    const p = s.markets.local.prices.glowgrain;
    expect(buyPrice(s, 'glowgrain')).toBeCloseTo(p * (1 + config.market.spread / 2), 10);
    expect(sellPrice(s, 'glowgrain')).toBeCloseTo(p * (1 - config.market.spread / 2), 10);
    const bought = apply(s, { type: 'buy', good: 'fencePart', qty: 4, supplier: 'orbital' });
    if (!bought.ok) throw new Error(bought.error);
    const landed = tick(tick(tick(bought.state).state).state);
    const sold = apply(landed.state, { type: 'sell', good: 'fencePart', qty: 4 });
    if (!sold.ok) throw new Error(sold.error);
    expect(sold.state.cash).toBeLessThan(s.cash);
  });

  it.each(Object.keys(config.crops))('crop good %s is buyable through a supplier and arrives as stock', (crop) => {
    const s = newGame(1);
    const r = apply(s, { type: 'buy', good: crop as GoodId, qty: 2, supplier: 'orbital' });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.orders.at(-1)).toMatchObject({ good: crop, qty: 2, supplier: 'orbital' });
    expect(r.state.cash).toBeLessThan(s.cash);
    const landed = tick(tick(tick(r.state).state).state).state;
    expect(landed.orders).toEqual([]);
    expect(landed.silo[crop as GoodId]).toBeGreaterThan(0); // delivered (crops may spoil a little on landing)
  });
});
