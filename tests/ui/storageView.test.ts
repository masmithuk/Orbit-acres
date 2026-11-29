import { describe, it, expect } from 'vitest';
import { apply } from '../../src/core/apply';
import { newGame } from '../../src/core/newGame';
import { config } from '../../src/core/config';
import { capacityLine, storageSummary } from '../../src/ui/storageView';
import type { GameState } from '../../src/core/state';

const s0 = newGame(1);
const without = (s: GameState, type: string): GameState => ({
  ...s,
  map: { ...s.map, tiles: s.map.tiles.map((t) => (t.structure?.type === type ? { kind: 'wild' as const } : t)) },
});

describe('storageSummary', () => {
  it('start state: one seed row, one part row, capacity breakdown', () => {
    const r = storageSummary(s0);
    expect(r.empty).toBe(false);
    expect(r.groups.map((g) => g.title)).toEqual(['Seeds', 'Parts']);
    expect(r.groups[0]!.rows).toEqual([{ good: 'seed:spudroot', label: '🌱 Spudroot seed', qty: 4 }]);
    expect(r.groups[1]!.rows[0]).toMatchObject({ good: 'turretKit', qty: 1 });
    expect(r.transit).toEqual([]);
    expect(r.silo).toBe(config.siloStorage.base);
    expect(r.house).toBe(config.storage.houseCap);
    expect(r.cap).toBe(110);
    expect(r.held).toBe(5);
    expect(r.inTransit).toBe(0);
    expect(r.used).toBe(5);
    expect(r.free).toBe(105);
    expect(r.silos).toBe(1);
    expect(r.perSilo).toBe(100);
    expect(capacityLine(r)).toBe('Silos 1 × 100 + House 10 = 110 · used 5 (held 5 + in transit 0) · free 105');
  });
  it('groups Seeds / Parts / Produce, sorted by name, crops carry spoil %', () => {
    const s = { ...s0, silo: { spudroot: 3, starberry: 2, glowgrain: 0, 'seed:starberry': 1, repairKit: 2, fencePart: 1 } };
    const r = storageSummary(s);
    expect(r.groups.map((g) => g.title)).toEqual(['Seeds', 'Parts', 'Produce']);
    expect(r.groups[0]!.rows.map((x) => x.good)).toEqual(['seed:starberry']);
    expect(r.groups[1]!.rows.map((x) => x.good)).toEqual(['fencePart', 'repairKit']);
    const produce = r.groups[2]!.rows;
    expect(produce.map((x) => x.good)).toEqual(['spudroot', 'starberry']);
    expect(produce.map((x) => x.spoilPct)).toEqual([2, 5]);
    expect(r.groups[1]!.rows[0]!.spoilPct).toBeUndefined();
  });
  it('produce rows carry the sell-all total (qty x sell price); others have none', () => {
    const s = { ...s0, silo: { spudroot: 3, turretKit: 1 } };
    const r = storageSummary(s);
    const sp = r.groups.find((g) => g.title === 'Produce')!.rows[0]!;
    expect(sp.sellTotal).toBeCloseTo(3 * s.markets.local.prices.spudroot * (1 - config.market.spread / 2));
    expect(r.groups.find((g) => g.title === 'Parts')!.rows[0]!.sellTotal).toBeUndefined();
  });
  it('in transit counts toward used and lists each order', () => {
    const s: GameState = { ...s0, orders: [{ id: 1, good: 'fencePart', qty: 7, supplier: 'orbital', arrivesDay: 4, paid: 10 }] };
    const r = storageSummary(s);
    expect(r.transit).toEqual([{ good: 'fencePart', label: '🧱 Fence part', qty: 7, arrivesDay: 4 }]);
    expect(r.held).toBe(5);
    expect(r.inTransit).toBe(7);
    expect(r.used).toBe(12);
    expect(r.free).toBe(98);
    expect(capacityLine(r)).toContain('used 12 (held 5 + in transit 7) · free 98');
  });
  it('no silo: silo part 0, "No silo" in the line', () => {
    const r = storageSummary(without(s0, 'silo'));
    expect(r.silo).toBe(0);
    expect(r.silos).toBe(0);
    expect(r.cap).toBe(10);
    expect(capacityLine(r)).toBe('No silo + House 10 = 10 · used 5 (held 5 + in transit 0) · free 5');
  });
  it('two silos with biggerSilo: "Silos 2 × 200 + House 10"', () => {
    const tiles = s0.map.tiles.slice();
    tiles[6 * s0.map.w + 6] = { kind: 'structure', structure: { type: 'silo', hp: 60 } };
    const r = storageSummary({ ...s0, tech: ['biggerSilo'], map: { ...s0.map, tiles } });
    expect(r.silo).toBe(400);
    expect(capacityLine(r)).toMatch(/^Silos 2 × 200 \+ House 10 = 410 · /);
  });
  it('empty state', () => {
    const r = storageSummary({ ...s0, silo: {} });
    expect(r.empty).toBe(true);
    expect(r.groups).toEqual([]);
    expect(r.held).toBe(0);
    expect(r.free).toBe(110);
  });
  it('bigger silo tech raises the silo part', () => {
    expect(storageSummary({ ...s0, tech: ['biggerSilo'] }).silo).toBe(200);
  });
  it('Sell all on a produce row: cash rises by sellTotal, qty becomes 0, row disappears', () => {
    const s = { ...s0, silo: { spudroot: 6, turretKit: 1 } };
    const row = storageSummary(s).groups.find((g) => g.title === 'Produce')!.rows[0]!;
    const r = apply(s, { type: 'sell', good: row.good, qty: row.qty });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.cash).toBeCloseTo(s.cash + row.sellTotal!);
    expect(r.state.silo.spudroot ?? 0).toBe(0);
    expect(storageSummary(r.state).groups.map((g) => g.title)).toEqual(['Parts']);
  });
});
