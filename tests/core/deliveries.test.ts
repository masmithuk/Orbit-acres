import { describe, it, expect } from 'vitest';
import { config } from '../../src/core/config';
import { apply } from '../../src/core/apply';
import { buyPrice, quote } from '../../src/core/market';
import { newGame } from '../../src/core/newGame';
import { deserialize, serialize } from '../../src/core/save';
import { siloCapacity, siloUsed } from '../../src/core/storage';
import { shouldStop, tick } from '../../src/core/tick';
import { fastForward } from '../../src/core/fastForward';
import type { GameState, SupplierId } from '../../src/core/state';

const buyOk = (s: GameState, supplier: SupplierId, good: 'fencePart' | 'turretKit' = 'fencePart', qty = 2): GameState => {
  const r = apply(s, { type: 'buy', good, qty, supplier });
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('suppliers config', () => {
  it('has the three suppliers', () => {
    expect(config.suppliers).toEqual([
      { id: 'kepler', name: 'Kepler Depot', days: 1, priceMult: 1.2 },
      { id: 'orbital', name: 'Orbital Exchange', days: 3, priceMult: 1 },
      { id: 'core', name: 'Core Worlds', days: 6, priceMult: 0.8 },
    ]);
  });
});

describe('quote', () => {
  it.each([['kepler', 1, 1.2], ['orbital', 3, 1], ['core', 6, 0.8]] as const)('%s', (id, days, mult) => {
    const s = newGame(1);
    const unit = buyPrice(s, 'fencePart') * mult;
    const q = quote(s, 'fencePart', 3, id);
    expect(q.unit).toBeCloseTo(unit, 10);
    expect(q.total).toBeCloseTo(3 * unit, 10);
    expect(q.arrivesDay).toBe(s.day + days);
  });
});

describe('buy creates an order', () => {
  it('pays now, reserves space, leaves silo unchanged', () => {
    const s = newGame(1);
    const next = buyOk(s, 'core');
    expect(next.cash).toBeCloseTo(s.cash - quote(s, 'fencePart', 2, 'core').total, 10);
    expect(next.silo).toEqual(s.silo);
    expect(next.orders).toEqual([{ id: 1, good: 'fencePart', qty: 2, supplier: 'core', arrivesDay: s.day + 6, paid: next.orders[0]!.paid }]);
    expect(next.orders[0]!.paid).toBeCloseTo(s.cash - next.cash, 10);
    expect(next.nextOrderId).toBe(2);
    expect(siloUsed(next)).toBe(siloUsed(s) + 2);
    expect(s.orders).toEqual([]);
  });
  it('unknown supplier fails; cash and capacity use the quote', () => {
    const s = newGame(1);
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 1, supplier: 'x' as SupplierId }).ok).toBe(false);
    expect(apply({ ...s, cash: 1 }, { type: 'buy', good: 'turretKit', qty: 1, supplier: 'core' })).toEqual({ ok: false, error: 'Not enough cash' });
  });
  it('in-transit units count against capacity', () => {
    const s = { ...newGame(1), cash: 100000 };
    const free = siloCapacity(s) - siloUsed(s);
    const next = buyOk(s, 'orbital', 'fencePart', free);
    expect(apply(next, { type: 'buy', good: 'fencePart', qty: 1, supplier: 'kepler' })).toEqual({ ok: false, error: 'Silo full' });
  });
});

describe('delivery in tick', () => {
  it('arrives on its day, emits delivery first, not before', () => {
    let s = buyOk(newGame(1), 'kepler');
    const day0 = s.day;
    const r = tick(s);
    expect(r.state.day).toBe(day0 + 1);
    expect(r.state.orders).toEqual([]);
    expect(r.state.silo.fencePart).toBe(2);
    expect(r.events[0]).toEqual({ kind: 'delivery', good: 'fencePart', qty: 2, supplier: 'kepler' });
    expect(shouldStop(r.events)).toBe(true);
    s = buyOk(newGame(1), 'orbital');
    const r1 = tick(s);
    expect(r1.state.orders).toHaveLength(1);
    expect(r1.events.some((e) => e.kind === 'delivery')).toBe(false);
  });
  it('delivers above capacity and blocks buys until room', () => {
    let s = { ...buyOk({ ...newGame(1), cash: 10000 }, 'kepler', 'fencePart', 5) };
    s = { ...s, map: { ...s.map, tiles: s.map.tiles.map((t) => (t.structure?.type === 'silo' ? { kind: 'cleared' as const } : t)) } };
    s = { ...s, silo: { glowgrain: 8 } };
    const r = tick(s);
    expect(r.state.silo.fencePart).toBe(5);
    expect(siloUsed(r.state)).toBeGreaterThan(siloCapacity(r.state));
    expect(apply(r.state, { type: 'buy', good: 'fencePart', qty: 1, supplier: 'kepler' })).toEqual({ ok: false, error: 'Silo full' });
  });
  it('fast-forward stops on delivery', () => {
    const s = buyOk(newGame(1), 'orbital');
    let cur = s;
    let ff = fastForward(cur, 10);
    while (!ff.events.some((e) => e.kind === 'delivery')) {
      expect(ff.state.day).toBeLessThan(s.day + 3);
      cur = ff.state;
      ff = fastForward(cur, 10);
    }
    expect(ff.state.day).toBe(s.day + 3);
    expect(ff.events.filter((e) => e.kind === 'delivery')).toHaveLength(1);
  });
  it('order ids increase and multiple orders deliver in order', () => {
    let s = buyOk(newGame(1), 'kepler');
    s = buyOk(s, 'kepler', 'turretKit', 1);
    expect(s.orders.map((o) => o.id)).toEqual([1, 2]);
    const r = tick(s);
    expect(r.events.slice(0, 2).map((e) => e.kind === 'delivery' && e.good)).toEqual(['fencePart', 'turretKit']);
  });
});

describe('determinism', () => {
  it('same seed + actions give deep-equal state', () => {
    const run = () => {
      let s = buyOk(newGame(7), 'core');
      s = buyOk(s, 'kepler', 'turretKit', 1);
      return fastForward(s, 8).state;
    };
    expect(run()).toEqual(run());
  });
});

describe('save v2', () => {
  it('round-trips v2 with orders', () => {
    const s = buyOk(newGame(3), 'orbital');
    expect(s.version).toBe(2);
    expect(deserialize(serialize(s))).toEqual({ state: s });
  });
  it('migrates v1 to v2', () => {
    const v2 = newGame(3);
    const v1: Record<string, unknown> = { ...v2, version: 1 };
    delete v1.orders;
    delete v1.nextOrderId;
    const r = deserialize(JSON.stringify(v1));
    expect(r).toEqual({ state: { ...v2, version: 2, orders: [], nextOrderId: 1 } });
  });
  it('v2 without orders array is corrupt; unknown versions are version', () => {
    const bad: Record<string, unknown> = { ...newGame(3) };
    delete bad.orders;
    expect(deserialize(JSON.stringify(bad))).toEqual({ error: 'corrupt' });
    expect(deserialize(JSON.stringify({ ...newGame(3), version: 3 }))).toEqual({ error: 'version' });
  });
});
