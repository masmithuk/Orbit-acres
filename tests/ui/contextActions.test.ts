import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { withTile } from '../../src/core/farm';
import { actionsForTile } from '../../src/ui/contextActions';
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

  it('cleared tile offers plant only for crops with seeds, no build without parts', () => {
    const s = newGame(1);
    expect(actionsForTile(s, 6, 6)).toEqual([{ type: 'plant', x: 6, y: 6, crop: 'spudroot' }]);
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
