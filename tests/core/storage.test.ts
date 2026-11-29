import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { siloUsed, siloCapacity, spoil } from '../../src/core/storage';
import { config } from '../../src/core/config';
import type { GameState } from '../../src/core/state';

function withSilo(s: GameState, silo: GameState['silo']): GameState {
  return { ...s, silo };
}

function readyPlot(s: GameState): GameState {
  const tiles = s.map.tiles.slice();
  tiles[6 * s.map.w + 6] = { kind: 'plot', crop: { id: 'spudroot', growth: 3, ready: true, daysReady: 0 } };
  return { ...s, map: { ...s.map, tiles } };
}

describe('storage', () => {
  it('capacity is silo 100 + house 10, silo +100 with biggerSilo', () => {
    const s = newGame(1);
    expect(config.storage.houseCap).toBe(10);
    expect(siloCapacity(s)).toBe(110);
    expect(siloCapacity({ ...s, tech: ['biggerSilo'] })).toBe(210);
  });

  it('siloUsed sums all stored units', () => {
    const s = withSilo(newGame(1), { spudroot: 5, 'seed:spudroot': 4, fencePart: 3 });
    expect(siloUsed(s)).toBe(12);
  });

  it('harvest beyond capacity stores only what fits and logs the loss', () => {
    const s = readyPlot(withSilo(newGame(1), { glowgrain: 108 }));
    const r = apply(s, { type: 'harvest', x: 6, y: 6 });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.silo.spudroot).toBe(2);
    expect(siloUsed(r.state)).toBe(110);
    expect(r.state.log[r.state.log.length - 1]).toMatch(/lost 2/i);
    expect(r.state.map.tiles[6 * s.map.w + 6]?.kind).toBe('cleared');
  });

  it('harvest that fits logs no loss', () => {
    const r = apply(readyPlot(newGame(1)), { type: 'harvest', x: 6, y: 6 });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.silo.spudroot).toBe(4);
    expect(r.state.log).toEqual(newGame(1).log);
  });

  it('buy beyond capacity fails', () => {
    const s = withSilo({ ...newGame(1), cash: 100000 }, { glowgrain: 109 });
    const r = apply(s, { type: 'buy', good: 'fencePart', qty: 2, supplier: 'orbital' });
    expect(r).toEqual({ ok: false, error: 'Silo full' });
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 1, supplier: 'orbital' }).ok).toBe(true);
  });

  it('units lost per day = floor(qty * rate): small lots never vanish', () => {
    expect(spoil(withSilo(newGame(1), { starberry: 1, spudroot: 10, glowgrain: 99 })).silo).toEqual({ starberry: 1, spudroot: 10, glowgrain: 99 });
    expect(spoil(withSilo(newGame(1), { starberry: 20, spudroot: 50 })).silo).toEqual({ starberry: 19, spudroot: 49 });
  });

  it('10 days of spoil on 100 starberry gives the floored-loss compounding', () => {
    let s = withSilo(newGame(1), { starberry: 100 });
    let expected = 100;
    for (let i = 0; i < 10; i++) {
      s = spoil(s);
      expected -= Math.floor(expected * 0.05);
    }
    expect(s.silo.starberry).toBe(expected);
    expect(expected).toBeGreaterThanOrEqual(57); // never loses more than the unfloored compounding
  });

  it('seeds and parts do not spoil; input not mutated', () => {
    const s = withSilo(newGame(1), { 'seed:starberry': 50, fencePart: 20, turretKit: 3, spudroot: 100 });
    const copy = structuredClone(s);
    const n = spoil(s);
    expect(s).toEqual(copy);
    expect(n.silo['seed:starberry']).toBe(50);
    expect(n.silo.fencePart).toBe(20);
    expect(n.silo.turretKit).toBe(3);
    expect(n.silo.spudroot).toBe(98);
  });
});
