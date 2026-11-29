import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { tileAt } from '../../src/core/farm';
import { config } from '../../src/core/config';
import type { GameState, StructureType } from '../../src/core/state';

const withPart = (part: 'fencePart' | 'turretKit' | 'droneKit', n = 1): GameState => {
  const s = newGame(1);
  return { ...s, silo: { ...s.silo, [part]: n } };
};

describe('build', () => {
  it.each([
    ['fence', 'fencePart', 30],
    ['turret', 'turretKit', 40],
    ['drone', 'droneKit', 20],
  ] as const)('%s consumes %s and gets hp %i', (type, part, hp) => {
    const s = { ...withPart(part, 2), tech: ['drones'] };
    const r = apply(s, { type: 'build', x: 6, y: 6, structure: type });
    if (!r.ok) throw new Error(r.error);
    expect(tileAt(r.state.map, 6, 6)).toEqual({ kind: 'structure', structure: { type, hp } });
    expect(r.state.silo[part]).toBe(1);
    expect(tileAt(s.map, 6, 6)?.kind).toBe('cleared');
  });
  it('config values', () => {
    expect(config.structures.fence).toEqual({ hp: 30, part: 'fencePart' });
    expect(config.structures.turret).toEqual({ hp: 40, part: 'turretKit', range: 3, dmg: 6 });
    expect(config.structures.drone).toEqual({ hp: 20, part: 'droneKit', range: 4, dmg: 4, antiAir: true });
    expect(config.demolishRefund).toBe(0.5);
  });
  it('fails without the part', () => {
    const r = apply(newGame(1), { type: 'build', x: 6, y: 6, structure: 'fence' });
    expect(r.ok).toBe(false);
  });
  it('fails on wild, plot, structure and out-of-bounds tiles', () => {
    const s = withPart('fencePart', 5);
    expect(apply(s, { type: 'build', x: 0, y: 0, structure: 'fence' }).ok).toBe(false);
    const planted = apply(s, { type: 'plant', x: 6, y: 6, crop: 'spudroot' });
    if (!planted.ok) throw new Error(planted.error);
    expect(apply(planted.state, { type: 'build', x: 6, y: 6, structure: 'fence' }).ok).toBe(false);
    expect(apply(s, { type: 'build', x: 7, y: 7, structure: 'fence' }).ok).toBe(false);
    expect(apply(s, { type: 'build', x: -1, y: 0, structure: 'fence' }).ok).toBe(false);
  });
  it('cannot build farmhouse or silo', () => {
    const s = withPart('fencePart');
    for (const t of ['farmhouse', 'silo'] as StructureType[]) {
      expect(apply(s, { type: 'build', x: 6, y: 6, structure: t }).ok).toBe(false);
    }
  });
  it('does not mutate input', () => {
    const s = withPart('fencePart');
    const before = JSON.stringify(s);
    apply(s, { type: 'build', x: 6, y: 6, structure: 'fence' });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('demolish', () => {
  it('refunds 50% of the part base price and clears the tile', () => {
    const b = apply(withPart('turretKit'), { type: 'build', x: 6, y: 6, structure: 'turret' });
    if (!b.ok) throw new Error(b.error);
    const r = apply(b.state, { type: 'demolish', x: 6, y: 6 });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.cash).toBe(b.state.cash + config.market.basePrices.turretKit * 0.5);
    expect(r.state.cash - b.state.cash).toBe(30);
    expect(tileAt(r.state.map, 6, 6)).toEqual({ kind: 'cleared' });
  });
  it('cannot demolish farmhouse, silo, or non-structures', () => {
    const s = newGame(1);
    expect(apply(s, { type: 'demolish', x: 7, y: 7 }).ok).toBe(false);
    expect(apply(s, { type: 'demolish', x: 8, y: 7 }).ok).toBe(false);
    expect(apply(s, { type: 'demolish', x: 6, y: 6 }).ok).toBe(false);
    expect(apply(s, { type: 'demolish', x: 99, y: 6 }).ok).toBe(false);
  });
});
