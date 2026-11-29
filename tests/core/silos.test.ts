import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { tileAt, withTile } from '../../src/core/farm';
import { battleStep, startBattle } from '../../src/core/battle';
import { retarget } from '../../src/core/battle/targeting';
import { deserialize, serialize } from '../../src/core/save';
import { siloCapacity } from '../../src/core/storage';
import { tick } from '../../src/core/tick';
import type { GameState, StructureType } from '../../src/core/state';

const struct = (s: GameState, x: number, y: number, type: StructureType): GameState =>
  withTile(s, x, y, { kind: 'structure', structure: { type, hp: config.structures[type].hp } });
const clear = (s: GameState, x: number, y: number): GameState => withTile(s, x, y, { kind: 'cleared' });
const ok = (r: ReturnType<typeof apply>): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
/** Start game with `n` silos: the starting one at (8,7) plus extras at (6,6), (9,6). */
const silos = (n: number, tech: string[] = []): GameState => {
  let s: GameState = { ...newGame(1), tech };
  if (n === 0) s = clear(s, 8, 7);
  for (const [x, y] of ([[6, 6], [9, 6]] as const).slice(0, Math.max(0, n - 1))) s = struct(s, x, y, 'silo');
  return s;
};

describe('siloKit config', () => {
  it('is a 150-cash part with flavour and a label; the silo is built from it', () => {
    expect(config.market.basePrices.siloKit).toBe(150);
    expect(config.structures.silo).toEqual({ hp: 60, part: 'siloKit' });
    expect(config.display.goodFlavour.siloKit.length).toBeGreaterThan(5);
    expect(config.display.partName.siloKit).toBe('🛢️ silo kit');
    expect(newGame(1).markets.local.prices.siloKit).toBe(150);
  });
});

describe('capacity with multiple silos', () => {
  it.each([
    [0, [], 10],
    [1, [], 110],
    [3, [], 310],
    [0, ['biggerSilo'], 10],
    [1, ['biggerSilo'], 210],
    [3, ['biggerSilo'], 610],
  ] as const)('%i silos, tech %j → %i', (n, tech, cap) => {
    expect(siloCapacity(silos(n, [...tech]))).toBe(cap);
  });
  it('no farmhouse: silos only', () => {
    expect(siloCapacity(clear(silos(3), 7, 7))).toBe(300);
  });
});

describe('build / demolish silo', () => {
  it('builds a silo on any cleared tile for one siloKit, even when a silo already stands', () => {
    const s = { ...newGame(1), silo: { siloKit: 2 } };
    const r = ok(apply(s, { type: 'build', x: 6, y: 6, structure: 'silo' }));
    expect(tileAt(r.map, 6, 6)).toEqual({ kind: 'structure', structure: { type: 'silo', hp: 60 } });
    expect(r.silo.siloKit).toBe(1);
    expect(siloCapacity(r)).toBe(210);
  });
  it('a turretKit no longer builds a silo; no kit → fails; not on wild', () => {
    const noSilo = clear(newGame(1), 8, 7);
    expect(apply({ ...noSilo, silo: { turretKit: 1 } }, { type: 'build', x: 8, y: 7, structure: 'silo' })).toEqual({ ok: false, error: 'No parts' });
    expect(apply({ ...noSilo, silo: { siloKit: 1 } }, { type: 'build', x: 0, y: 0, structure: 'silo' }).ok).toBe(false);
  });
  it('demolish refunds 50% of the siloKit price; the last silo can go too (house still holds 10)', () => {
    const s = newGame(1);
    const r = ok(apply(s, { type: 'demolish', x: 8, y: 7 }));
    expect(r.cash).toBe(s.cash + 75);
    expect(tileAt(r.map, 8, 7)).toEqual({ kind: 'cleared' });
    expect(siloCapacity(r)).toBe(10);
  });
});

describe('raiders and silo loss', () => {
  it('raiders target the nearest standing silo', () => {
    const s = struct(newGame(1), 1, 7, 'silo');
    const near = retarget(s.map, { id: 1, type: 'raider', x: 0, y: 7, hp: 15, path: [] });
    expect(near[near.length - 1]).toEqual([1, 7]);
    const far = retarget(s.map, { id: 1, type: 'raider', x: 15, y: 7, hp: 15, path: [] });
    expect(far[far.length - 1]).toEqual([8, 7]);
    // With no silo, the farmhouse.
    const none = retarget(clear(clear(s, 1, 7), 8, 7).map, { id: 1, type: 'raider', x: 0, y: 7, hp: 15, path: [] });
    expect(none[none.length - 1]).toEqual([7, 7]);
  });
  it('a destroyed silo trims held goods to the new capacity (other silos still count)', () => {
    // Two silos + house = 210. 150 held; losing the edge silo leaves 110, so 40 go (crops first).
    let s = struct(newGame(1), 1, 7, 'silo');
    s = { ...s, silo: { spudroot: 30, fencePart: 120 } };
    s = { ...s, nextWave: { ...s.nextWave, aliens: [{ type: 'raider', count: 1 }] } };
    s = startBattle(s);
    s = { ...s, battle: { ...s.battle!, aliens: [{ id: 1, type: 'raider', x: 1, y: 7, hp: 1e9, path: [] }] } };
    while (tileAt(s.map, 1, 7)?.kind === 'structure') s = battleStep(s);
    expect(s.silo).toEqual({ fencePart: 110 });
    expect(s.battle!.losses.goodsLost).toBe(40);
    expect(s.battle!.tally.events.find((e) => e.kind === 'silo')).toMatchObject({ goodsLost: 40, goodsKept: 110 });
    s = { ...s, battle: { ...s.battle!, aliens: [] } };
    s = battleStep(s);
    expect(s.battle!.losses.cause).toContain('Silo destroyed by raiders: 40 goods lost');
  });
});

describe('save normalisation', () => {
  it('a v2 save lacking siloKit gains it at its base price', () => {
    const d = JSON.parse(serialize(newGame(1)));
    delete d.markets.local.prices.siloKit;
    const r = deserialize(JSON.stringify(d));
    if (!('state' in r)) throw new Error(r.error);
    expect(r.state.markets.local.prices.siloKit).toBe(150);
    expect(tick(r.state).state.markets.local.prices.siloKit).toBeGreaterThan(0);
  });
  it('the v1 fixture gains siloKit and keeps its other prices', async () => {
    const fixture = (await import('../fixtures/v1-save.json')).default as unknown as GameState;
    const r = deserialize(JSON.stringify(fixture));
    if (!('state' in r)) throw new Error(r.error);
    expect(r.state.markets.local.prices.siloKit).toBe(150);
    expect(r.state.markets.local.prices.spudroot).toBe(fixture.markets.local.prices.spudroot);
  });
});

describe('end to end: buy a siloKit, it arrives, build it', () => {
  it('capacity rises by 100', () => {
    let s: GameState = { ...newGame(1), cash: 1000 };
    s = ok(apply(s, { type: 'buy', good: 'siloKit', qty: 1, supplier: 'kepler' }));
    s = tick(s).state;
    expect(s.silo.siloKit).toBe(1);
    const before = siloCapacity(s);
    s = ok(apply(s, { type: 'build', x: 6, y: 6, structure: 'silo' }));
    expect(siloCapacity(s)).toBe(before + 100);
  });
});

describe('review round 1: demolish guard and price normalisation', () => {
  const ERR = 'Storage too full: empty it first';
  it('refuses demolishing a silo when held goods would not fit the remaining capacity', () => {
    const s = { ...newGame(1), silo: { fencePart: 11 } }; // capacity left after demolish: 10
    expect(apply(s, { type: 'demolish', x: 8, y: 7 })).toEqual({ ok: false, error: ERR });
    expect(apply({ ...s, silo: { fencePart: 10 } }, { type: 'demolish', x: 8, y: 7 }).ok).toBe(true);
  });
  it('counts in-transit orders', () => {
    const order = { id: 1, good: 'fencePart' as const, qty: 6, supplier: 'core' as const, arrivesDay: 9, paid: 1 };
    const s: GameState = { ...newGame(1), silo: { fencePart: 5 }, orders: [order], nextOrderId: 2 };
    expect(apply(s, { type: 'demolish', x: 8, y: 7 })).toEqual({ ok: false, error: ERR });
    expect(apply({ ...s, silo: { fencePart: 4 } }, { type: 'demolish', x: 8, y: 7 }).ok).toBe(true);
  });
  it('with a second silo, one can go while the rest still fit', () => {
    const s = { ...struct(newGame(1), 6, 6, 'silo'), silo: { fencePart: 110 } };
    const r = ok(apply(s, { type: 'demolish', x: 6, y: 6 }));
    expect(apply(r, { type: 'demolish', x: 8, y: 7 })).toEqual({ ok: false, error: ERR });
  });
  it('other structures are not affected by a full store', () => {
    const s = struct({ ...newGame(1), silo: { fencePart: 110 } }, 6, 6, 'fence');
    expect(apply(s, { type: 'demolish', x: 6, y: 6 }).ok).toBe(true);
  });
  it('deserialize replaces non-finite or non-number saved prices with base prices', () => {
    const d = JSON.parse(serialize(newGame(1)));
    d.markets.local.prices.spudroot = null;
    d.markets.local.prices.turretKit = 'cheap';
    d.markets.local.prices.fencePart = 12.5;
    const r = deserialize(JSON.stringify(d).replace('"glowgrain":9', '"glowgrain":1e999'));
    if (!('state' in r)) throw new Error(r.error);
    const p = r.state.markets.local.prices;
    expect(p.spudroot).toBe(config.market.basePrices.spudroot);
    expect(p.turretKit).toBe(config.market.basePrices.turretKit);
    expect(p.glowgrain).toBe(config.market.basePrices.glowgrain);
    expect(p.fencePart).toBe(12.5);
  });
});
