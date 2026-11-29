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

describe('review fixes', () => {
  const poor = (s: GameState): GameState => ({ ...s, cash: 0, silo: {} });

  it('bankruptcy and lowFunds never trigger while orders are in transit', async () => {
    const { checkBankrupt, lowFunds } = await import('../../src/core/endgame');
    const base = poor(newGame(1));
    expect(checkBankrupt(base).state.status).toBe('lost');
    expect(lowFunds(base)).toBe(true);
    const order = { id: 1, good: 'fencePart' as const, qty: 1, supplier: 'core' as const, arrivesDay: 7, paid: 8 };
    const withOrder = { ...base, orders: [order], nextOrderId: 2 };
    expect(checkBankrupt(withOrder)).toEqual({ state: withOrder, events: [] });
    expect(lowFunds(withOrder)).toBe(false);
  });

  it('silo destruction trims held goods only: 5 held + 8 in transit keeps 5, loses 0', async () => {
    const { startBattle, battleStep } = await import('../../src/core/battle');
    let s: GameState = { ...newGame(1), silo: { spudroot: 5 }, orders: [{ id: 1, good: 'fencePart', qty: 8, supplier: 'core', arrivesDay: 9, paid: 1 }], nextOrderId: 2 };
    s = { ...s, nextWave: { ...s.nextWave, aliens: [{ type: 'raider', count: 3 }] } };
    s = startBattle(s);
    while (!s.battle!.done) s = battleStep(s);
    expect(s.silo).toEqual({ spudroot: 5 });
    expect(s.battle!.losses.goodsLost).toBe(0);
    expect(s.battle!.losses.cause).toContain('Silo destroyed by raiders: 0 goods lost (house kept 5)');
    expect(s.orders).toHaveLength(1);
  });

  it('trimSilo ignores in-transit and reports held after trim', async () => {
    const { trimSilo, heldUnits } = await import('../../src/core/storage');
    const r = trimSilo({ spudroot: 4, fencePart: 12 }, 10);
    expect(r.lost).toBe(6);
    expect(heldUnits(r.silo)).toBe(10);
  });

  it('a delivery landing on the wave-arrival tick is delivered, not lost', () => {
    let s = buyOk({ ...newGame(1), cash: 10000 }, 'kepler');
    s = { ...s, day: s.nextWave.day - 1, orders: s.orders.map((o) => ({ ...o, arrivesDay: s.nextWave.day })) };
    const r = tick(s);
    expect(r.events[0]).toMatchObject({ kind: 'delivery' });
    expect(r.events.some((e) => e.kind === 'waveArrived')).toBe(true);
    expect(r.state.battle).not.toBeNull();
    expect(r.state.orders).toEqual([]);
    expect(r.state.silo.fencePart).toBe(2);
  });

  it('save mid-transit then reload delivers exactly once', () => {
    const s = buyOk(newGame(2), 'kepler');
    const loaded = deserialize(serialize(s));
    if (!('state' in loaded)) throw new Error(loaded.error);
    const a = tick(loaded.state);
    expect(a.events.filter((e) => e.kind === 'delivery')).toHaveLength(1);
    expect(a.state.silo.fencePart).toBe(2);
    const b = tick(a.state);
    expect(b.events.some((e) => e.kind === 'delivery')).toBe(false);
    expect(b.state.silo.fencePart).toBe(2);
  });

  it('validates each order entry in a v2 save', () => {
    const good = { id: 1, good: 'fencePart', qty: 1, supplier: 'core', arrivesDay: 5, paid: 3 };
    const load = (o: unknown) => deserialize(JSON.stringify({ ...newGame(1), orders: [o], nextOrderId: 2 }));
    expect('state' in load(good)).toBe(true);
    for (const bad of [null, 'x', { ...good, id: '1' }, { ...good, qty: undefined }, { ...good, arrivesDay: null }, { ...good, paid: 'a' },
      { ...good, supplier: 'moon' }, { ...good, good: 'toString' }, { ...good, good: 'nope' }, { ...good, good: 3 }]) {
      expect(load(bad)).toEqual({ error: 'corrupt' });
    }
  });

  it('migrates a frozen v1 JSON fixture', async () => {
    const fixture = (await import('../fixtures/v1-save.json')).default as Record<string, unknown>;
    expect(fixture.orders).toBeUndefined();
    const raw = JSON.stringify(fixture);
    const r = deserialize(raw);
    if (!('state' in r)) throw new Error(r.error);
    expect(r.state).toMatchObject({ version: 2, orders: [], nextOrderId: 1, seed: 1, day: 1, cash: 500 });
    expect(tick(r.state).state.day).toBe(2);
  });
});
