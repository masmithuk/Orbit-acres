import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { quote, buyPrice } from '../../src/core/market';
import { describeEvent } from '../../src/ui/eventText';
import { supplierChips, DEFAULT_SUPPLIER } from '../../src/ui/supplierChips';
import { nextSelection } from '../../src/ui/contextActions';

describe('supplierChips', () => {
  it('lists every supplier with name, 1dp unit price and arrival day', () => {
    const s = newGame(5);
    const base = buyPrice(s, 'turretKit');
    const chips = supplierChips(s, 'turretKit');
    expect(chips.map((c) => c.id)).toEqual(['kepler', 'orbital', 'core']);
    expect(chips.map((c) => c.name)).toEqual(['Kepler Depot', 'Orbital Exchange', 'Core Worlds']);
    expect(chips[0]!.price).toBe((base * 1.2).toFixed(1));
    expect(chips[1]!.price).toBe(base.toFixed(1));
    expect(chips[2]!.price).toBe((base * 0.8).toFixed(1));
    expect(chips.map((c) => c.day)).toEqual([`day ${s.day + 1}`, `day ${s.day + 3}`, `day ${s.day + 6}`]);
  });
  it('defaults to orbital', () => expect(DEFAULT_SUPPLIER).toBe('orbital'));
});

describe('describeEvent delivery', () => {
  it('uses the supplier name and part label', () => {
    expect(describeEvent({ kind: 'delivery', good: 'turretKit', qty: 5, supplier: 'kepler' })).toBe(
      '📦 Delivered: 5 × 🔫 Turret kit (Kepler Depot)',
    );
  });
  it('falls back to the raw id for an unknown supplier', () => {
    expect(describeEvent({ kind: 'delivery', good: 'turretKit', qty: 1, supplier: 'zzz' as never })).toContain('(zzz)');
  });
});

describe('nextSelection', () => {
  it('selects, switches, and deselects on a repeat tap', () => {
    expect(nextSelection(null, 1, 2)).toEqual({ x: 1, y: 2 });
    expect(nextSelection({ x: 1, y: 2 }, 3, 4)).toEqual({ x: 3, y: 4 });
    expect(nextSelection({ x: 1, y: 2 }, 1, 2)).toBeNull();
  });
});

describe('buy dispatch matches quote', () => {
  it.each(['kepler', 'orbital', 'core'] as const)('order from %s uses quote paid/arrivesDay', (supplier) => {
    const s = { ...newGame(5), cash: 100000 };
    const q = quote(s, 'turretKit', 2, supplier);
    const r = apply(s, { type: 'buy', good: 'turretKit', qty: 2, supplier });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.orders.at(-1)).toMatchObject({ paid: q.total, arrivesDay: q.arrivesDay, supplier });
    expect(r.state.cash).toBeCloseTo(s.cash - q.total);
  });
});
