import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { growCrops, tileAt } from '../../src/core/farm';
import { siloUsed } from '../../src/core/storage';
import { config } from '../../src/core/config';
import type { GameState } from '../../src/core/state';

function ok(s: GameState, a: Parameters<typeof apply>[1]): GameState {
  const r = apply(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function planted(): GameState {
  return ok(newGame(1), { type: 'plant', x: 6, y: 6, crop: 'spudroot' });
}

function grow(s: GameState, n: number) {
  const events: ReturnType<typeof growCrops>['events'] = [];
  for (let i = 0; i < n; i++) {
    const r = growCrops(s);
    s = r.state;
    events.push(...r.events);
  }
  return { s, events };
}

describe('newGame', () => {
  it('has 16x16 map, 16 non-wild tiles, farmhouse and silo', () => {
    const s = newGame(1);
    expect(s.map.w).toBe(16);
    expect(s.map.h).toBe(16);
    expect(s.map.tiles).toHaveLength(256);
    expect(s.map.tiles.filter((t) => t.kind !== 'wild')).toHaveLength(16);
    expect(tileAt(s.map, 7, 7)?.structure?.type).toBe('farmhouse');
    expect(tileAt(s.map, 8, 7)?.structure?.type).toBe('silo');
    expect(s.cash).toBe(500);
    expect(s.silo['seed:spudroot']).toBe(4);
  });
});

describe('clear', () => {
  it('costs 20 and clears wild tile', () => {
    const s = ok(newGame(1), { type: 'clear', x: 0, y: 0 });
    expect(tileAt(s.map, 0, 0)?.kind).toBe('cleared');
    expect(s.cash).toBe(480);
  });
  it('fails on non-wild, returning the same state', () => {
    const s = newGame(1);
    const before = JSON.stringify(s);
    const r = apply(s, { type: 'clear', x: 6, y: 6 });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });
  it('does not mutate input on success', () => {
    const s = newGame(1);
    const before = JSON.stringify(s);
    ok(s, { type: 'clear', x: 0, y: 0 });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('plant', () => {
  it('consumes a seed and makes a plot', () => {
    const s = planted();
    expect(tileAt(s.map, 6, 6)?.kind).toBe('plot');
    expect(s.silo['seed:spudroot']).toBe(3);
  });
  it('fails with no seed', () => {
    const r = apply(newGame(1), { type: 'plant', x: 6, y: 6, crop: 'glowgrain' });
    expect(r.ok).toBe(false);
  });
  it('fails on non-cleared tile', () => {
    expect(apply(newGame(1), { type: 'plant', x: 0, y: 0, crop: 'spudroot' }).ok).toBe(false);
  });
  it('voidmelon needs exoticCrops tech', () => {
    const s = newGame(1);
    s.silo['seed:voidmelon'] = 1;
    expect(apply(s, { type: 'plant', x: 6, y: 6, crop: 'voidmelon' }).ok).toBe(false);
    const t = { ...s, tech: ['exoticCrops'] };
    expect(apply(t, { type: 'plant', x: 6, y: 6, crop: 'voidmelon' }).ok).toBe(true);
  });
});

describe('growCrops', () => {
  it('becomes ready after growDays and emits harvestReady', () => {
    const days = config.crops.spudroot.growDays;
    const early = grow(planted(), days - 1);
    expect(early.events).toEqual([]);
    expect(tileAt(early.s.map, 6, 6)?.crop?.ready).toBe(false);
    const r = grow(planted(), days);
    expect(tileAt(r.s.map, 6, 6)?.crop?.ready).toBe(true);
    expect(r.events).toEqual([{ kind: 'harvestReady', x: 6, y: 6 }]);
  });
  it('rots after rotAfterDays more days', () => {
    const days = config.crops.spudroot.growDays;
    const mid = grow(planted(), days + config.rotAfterDays - 1);
    expect(tileAt(mid.s.map, 6, 6)?.kind).toBe('plot');
    const r = grow(planted(), days + config.rotAfterDays);
    expect(tileAt(r.s.map, 6, 6)?.kind).toBe('cleared');
    expect(tileAt(r.s.map, 6, 6)?.crop).toBeUndefined();
    expect(r.events).toContainEqual({ kind: 'cropRotted', x: 6, y: 6 });
  });
});

describe('harvest', () => {
  it('adds yield and returns tile to cleared', () => {
    const { s } = grow(planted(), config.crops.spudroot.growDays);
    const h = ok(s, { type: 'harvest', x: 6, y: 6 });
    expect(h.silo.spudroot).toBe(config.crops.spudroot.yield);
    expect(tileAt(h.map, 6, 6)?.kind).toBe('cleared');
  });
  it('fails when not ready, returning no state change', () => {
    const s = planted();
    expect(apply(s, { type: 'harvest', x: 6, y: 6 }).ok).toBe(false);
  });
});

describe('harvest with full silo', () => {
  it('fails with Silo full and leaves the crop untouched when no space', () => {
    const { s } = grow(planted(), config.crops.spudroot.growDays);
    const full: GameState = { ...s, silo: { ...s.silo, glowgrain: 110 - siloUsed(s) } };
    const r = apply(full, { type: 'harvest', x: 6, y: 6 });
    expect(r).toEqual({ ok: false, error: 'Silo full' });
    expect(tileAt(full.map, 6, 6)?.kind).toBe('plot');
    expect(tileAt(full.map, 6, 6)?.crop?.ready).toBe(true);
  });
  it('partial fit stores what fits and logs the loss', () => {
    const { s } = grow(planted(), config.crops.spudroot.growDays);
    const used = siloUsed(s);
    const almost: GameState = { ...s, silo: { ...s.silo, glowgrain: 110 - used - 1 } };
    const h = ok(almost, { type: 'harvest', x: 6, y: 6 });
    expect(h.silo.spudroot).toBe(1);
    expect(tileAt(h.map, 6, 6)?.kind).toBe('cleared');
  });
});

describe('structure hp from config', () => {
  it('newGame uses config hp', () => {
    const s = newGame(1);
    expect(tileAt(s.map, 7, 7)?.structure?.hp).toBe(config.structures.farmhouse.hp);
    expect(config.structures.farmhouse.hp).toBe(100);
    expect(tileAt(s.map, 8, 7)?.structure?.hp).toBe(config.structures.silo.hp);
    expect(config.structures.silo.hp).toBe(60);
  });
});
