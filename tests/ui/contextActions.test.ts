import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { withTile } from '../../src/core/farm';
import { actionsForTile, demolishBlockedReason, unusableReasons } from '../../src/ui/contextActions';
import { actionLabel, describeTile } from '../../src/ui/labels';
import type { GameState } from '../../src/core/state';

const ok = (s: GameState, a: Parameters<typeof apply>[1]): GameState => {
  const r = apply(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const types = (s: GameState, x: number, y: number) => actionsForTile(s, x, y).map((a) => a.type);

describe('actionsForTile', () => {
  it('wild tile offers only clear', () => {
    expect(actionsForTile(newGame(1), 0, 0)).toEqual([{ type: 'clear', x: 0, y: 0 }]);
  });

  it('wild tile offers nothing when cash is short', () => {
    const s = { ...newGame(1), cash: 0 };
    expect(actionsForTile(s, 0, 0)).toEqual([]);
  });

  it('cleared tile offers plant for seeded crops and the starting turret, no other build', () => {
    const s = newGame(1);
    expect(actionsForTile(s, 6, 6)).toEqual([
      { type: 'plant', x: 6, y: 6, crop: 'spudroot' },
      { type: 'build', x: 6, y: 6, structure: 'turret' },
    ]);
    expect(actionsForTile({ ...s, silo: { 'seed:spudroot': 4 } }, 6, 6)).toEqual([{ type: 'plant', x: 6, y: 6, crop: 'spudroot' }]);
  });

  it('cleared tile offers build for structures whose part is in the silo', () => {
    let s = newGame(1);
    s = { ...s, silo: { ...s.silo, fencePart: 1, droneKit: 1 } };
    const acts = actionsForTile(s, 6, 6);
    expect(acts).toContainEqual({ type: 'build', x: 6, y: 6, structure: 'fence' });
    // drone needs tech
    expect(acts.some((a) => a.type === 'build' && a.structure === 'drone')).toBe(false);
    s = { ...s, tech: ['drones'] };
    expect(actionsForTile(s, 6, 6)).toContainEqual({ type: 'build', x: 6, y: 6, structure: 'drone' });
  });

  it('voidmelon is offered only with exoticCrops tech', () => {
    let s = newGame(1);
    s = { ...s, silo: { ...s.silo, 'seed:voidmelon': 1 } };
    expect(actionsForTile(s, 6, 6).some((a) => a.type === 'plant' && a.crop === 'voidmelon')).toBe(false);
    s = { ...s, tech: ['exoticCrops'] };
    expect(actionsForTile(s, 6, 6).some((a) => a.type === 'plant' && a.crop === 'voidmelon')).toBe(true);
  });

  it('growing plot offers nothing; ready plot offers harvest', () => {
    let s = ok(newGame(1), { type: 'plant', x: 6, y: 6, crop: 'spudroot' });
    expect(actionsForTile(s, 6, 6)).toEqual([]);
    s = withTile(s, 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 3, ready: true, daysReady: 0 } });
    expect(actionsForTile(s, 6, 6)).toEqual([{ type: 'harvest', x: 6, y: 6 }]);
  });

  it('built fence offers demolish; farmhouse offers nothing', () => {
    let s = newGame(1);
    s = { ...s, silo: { ...s.silo, fencePart: 1 } };
    s = ok(s, { type: 'build', x: 6, y: 6, structure: 'fence' });
    expect(types(s, 6, 6)).toEqual(['demolish']);
    expect(actionsForTile(s, 7, 7)).toEqual([]);
  });

  it('returns nothing out of bounds or after game over', () => {
    const s = newGame(1);
    expect(actionsForTile(s, -1, 0)).toEqual([]);
    expect(actionsForTile({ ...s, status: 'lost' }, 0, 0)).toEqual([]);
  });
});

describe('repair and silo build offers', () => {
  it('offers repair on a damaged structure with a kit, labelled with hp', () => {
    let s = newGame(1);
    s = withTile({ ...s, silo: { ...s.silo, repairKit: 1 } }, 7, 7, { kind: 'structure', structure: { type: 'farmhouse', hp: 40 } });
    expect(actionsForTile(s, 7, 7)).toContainEqual({ type: 'repair', x: 7, y: 7 });
    expect(actionLabel(s, { type: 'repair', x: 7, y: 7 })).toBe('Repair (+25 hp, 1 kit)');
    expect(describeTile(s, 7, 7)).toContain('hp 40/100');
    expect(types(newGame(1), 7, 7)).not.toContain('repair');
  });
  it('offers Build silo on any cleared tile only while a silo kit is held', () => {
    const s = { ...newGame(1), silo: { siloKit: 1 } };
    expect(actionsForTile(s, 6, 6)).toContainEqual({ type: 'build', x: 6, y: 6, structure: 'silo' });
    expect(actionLabel(s, { type: 'build', x: 6, y: 6, structure: 'silo' })).toBe('Build 🛢️ silo');
    expect(actionsForTile(newGame(1), 6, 6).some((a) => a.type === 'build' && a.structure === 'silo')).toBe(false);
  });
  it('offers demolish on the silo', () => {
    expect(actionsForTile(newGame(1), 8, 7)).toContainEqual({ type: 'demolish', x: 8, y: 7 });
  });
});

describe('unusableReasons', () => {
  const held = (s: GameState, extra: GameState['silo']): GameState => ({ ...s, silo: { ...s.silo, ...extra } });
  const cost = config.clearCost;

  it('wild tile: held parts and seeds say to clear first, once', () => {
    const s = held(newGame(1), { fencePart: 2, turretKit: 1 });
    expect(unusableReasons(s, 0, 0)).toEqual([`Clear this land first (${cost} cash)`]);
  });

  it('drone kit without Drones tech on a cleared tile', () => {
    const s = held(newGame(1), { droneKit: 1 });
    expect(unusableReasons(s, 6, 6)).toEqual(['Drone kit: research Drones first']);
    expect(unusableReasons({ ...s, tech: ['drones'] }, 6, 6)).toEqual([]);
  });

  it('occupied tile (structure or plot) says Tile occupied', () => {
    const s = held(newGame(1), { fencePart: 1 });
    const plot = withTile(s, 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 0, ready: false, daysReady: 0 } });
    expect(unusableReasons(plot, 6, 6)).toEqual(['Tile occupied']);
    expect(unusableReasons(s, 7, 7)).toEqual(['Tile occupied']);
  });

  it('never says Tile occupied while the tile has actions (ready crop -> Harvest)', () => {
    const s = held(newGame(1), { fencePart: 1 });
    const ready = withTile(s, 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 9, ready: true, daysReady: 0 } });
    expect(actionsForTile(ready, 6, 6).length).toBeGreaterThan(0);
    expect(unusableReasons(ready, 6, 6)).toEqual([]);
  });

  it('voidmelon seed without Exotic crops tech', () => {
    const s = held(newGame(1), { 'seed:voidmelon': 2 });
    expect(unusableReasons(s, 6, 6)).toEqual(['Research Exotic crops first']);
    expect(unusableReasons({ ...s, tech: ['exoticCrops'] }, 6, 6)).toEqual([]);
  });

  it('cleared tile, crop held but no plantable seed: says to buy seeds', () => {
    const s = { ...newGame(1), silo: { spudroot: 3 } };
    expect(unusableReasons(s, 6, 6)).toEqual(['Buy seeds to plant']);
    // not on a wild tile, and not once a plantable seed is held
    expect(unusableReasons(s, 0, 0)).toEqual([]);
    expect(unusableReasons({ ...s, silo: { spudroot: 3, 'seed:spudroot': 1 } }, 6, 6)).toEqual([]);
    // an unresearched seed is not plantable
    expect(unusableReasons({ ...s, silo: { spudroot: 3, 'seed:voidmelon': 1 } }, 6, 6)).toEqual([
      'Research Exotic crops first',
      'Buy seeds to plant',
    ]);
  });

  it('nothing held that matters -> no reasons; usable items -> no reasons', () => {
    const none: GameState = { ...newGame(1), silo: {} };
    expect(unusableReasons(none, 0, 0)).toEqual([]);
    expect(unusableReasons(newGame(1), 6, 6)).toEqual([]);
  });
});

describe('demolishBlockedReason', () => {
  it('names why a full silo cannot be demolished; null otherwise', () => {
    const full = { ...newGame(1), silo: { fencePart: 50 } };
    expect(actionsForTile(full, 8, 7).some((a) => a.type === 'demolish')).toBe(false);
    expect(demolishBlockedReason(full, 8, 7)).toBe('Storage too full: empty it first');
    expect(demolishBlockedReason(newGame(1), 8, 7)).toBeNull();
    expect(demolishBlockedReason(full, 7, 7)).toBeNull(); // farmhouse is never demolishable
    expect(demolishBlockedReason(full, 6, 6)).toBeNull();
  });
});
