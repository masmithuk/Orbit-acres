import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { withTile } from '../../src/core/farm';
import {
  buildActions, clearActions, demolishActions, harvestActions, harvestAllActions, plantActions,
  plantAllActions, repairActions, repairAllActions, runBatch, sellAllProduceActions, summarizeBatch,
} from '../../src/core/batch';
import { config } from '../../src/core/config';
import type { Action, CropId, GameState } from '../../src/core/state';

const ready = (s: GameState, x: number, y: number, id: CropId = 'spudroot'): GameState =>
  withTile(s, x, y, { kind: 'plot', crop: { id, growth: 9, ready: true, daysReady: 0 } });
const pos = (a: Action) => ('x' in a ? `${a.x},${a.y}` : a.type);

describe('runBatch', () => {
  it('applies in order, skips failures, never mutates the input', () => {
    const s = newGame(1); // 4 spudroot seeds, 14 cleared tiles
    const snapshot = structuredClone(s);
    const r = runBatch(s, plantAllActions(s, 'spudroot'));
    expect(r.done).toHaveLength(4);
    expect(r.failed).toHaveLength(10);
    expect(r.failed.every((f) => f.error === 'No seeds')).toBe(true);
    expect(r.state.silo['seed:spudroot']).toBe(0);
    expect(s).toEqual(snapshot);
  });

  it('is deterministic: same state + actions gives deep-equal results', () => {
    const s = newGame(7);
    const acts = plantAllActions(s, 'spudroot');
    expect(runBatch(s, acts)).toEqual(runBatch(s, acts));
  });

  it('returns the state unchanged for an empty batch', () => {
    const s = newGame(1);
    expect(runBatch(s, [])).toEqual({ state: s, done: [], failed: [] });
  });
});

describe('builders', () => {
  it('plantAllActions targets every cleared tile, y-major', () => {
    const acts = plantAllActions(newGame(1), 'glowgrain');
    expect(acts).toHaveLength(14);
    expect(acts.map(pos).slice(0, 7)).toEqual(['6,6', '7,6', '8,6', '9,6', '6,7', '9,7', '6,8']);
    expect(acts.every((a) => a.type === 'plant' && a.crop === 'glowgrain')).toBe(true);
  });

  it('harvestAllActions lists only ready crops in y-major order', () => {
    let s = newGame(1);
    s = ready(s, 9, 8);
    s = ready(s, 6, 6);
    s = withTile(s, 7, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 1, ready: false, daysReady: 0 } });
    expect(harvestAllActions(s).map(pos)).toEqual(['6,6', '9,8']);
  });

  it('repairAllActions puts the farmhouse first, then tile order, skipping undamaged', () => {
    let s = newGame(1);
    s = withTile(s, 6, 6, { kind: 'structure', structure: { type: 'fence', hp: 5 } });
    s = withTile(s, 9, 9, { kind: 'structure', structure: { type: 'turret', hp: 10 } });
    s = withTile(s, 8, 6, { kind: 'structure', structure: { type: 'fence', hp: config.structures.fence.hp } });
    s = withTile(s, 7, 7, { kind: 'structure', structure: { type: 'farmhouse', hp: 50 } });
    expect(repairAllActions(s).map(pos)).toEqual(['7,7', '6,6', '9,9']);
  });

  it('sellAllProduceActions sells each held crop once, quantity = held, never seeds/parts', () => {
    let s = newGame(1);
    s = { ...s, silo: { ...s.silo, glowgrain: 5, spudroot: 12, fencePart: 3 } };
    expect(sellAllProduceActions(s)).toEqual([
      { type: 'sell', good: 'spudroot', qty: 12 },
      { type: 'sell', good: 'glowgrain', qty: 5 },
    ]);
    expect(sellAllProduceActions(newGame(1))).toEqual([]);
  });

  it('selection builders filter by tile kind and sort y-major regardless of input order', () => {
    let s = newGame(1);
    s = ready(s, 6, 7);
    const tiles = [{ x: 9, y: 9 }, { x: 0, y: 0 }, { x: 6, y: 7 }, { x: 6, y: 6 }, { x: 7, y: 7 }, { x: 8, y: 7 }];
    expect(clearActions(s, tiles).map(pos)).toEqual(['0,0']);
    expect(plantActions(s, tiles, 'spudroot').map(pos)).toEqual(['6,6', '9,9']);
    expect(buildActions(s, tiles, 'turret').map(pos)).toEqual(['6,6', '9,9']);
    expect(harvestActions(s, tiles).map(pos)).toEqual(['6,7']);
    expect(demolishActions(s, tiles).map(pos)).toEqual(['8,7']); // the silo can be demolished, the farmhouse cannot
    const t2 = withTile(s, 9, 9, { kind: 'structure', structure: { type: 'fence', hp: 1 } });
    expect(demolishActions(t2, tiles).map(pos)).toEqual(['8,7', '9,9']);
    expect(repairActions(t2, tiles).map(pos)).toEqual(['9,9']);
  });
});

describe('summarizeBatch', () => {
  it('summarises a harvest with yields per crop', () => {
    let s = newGame(1);
    s = ready(ready(s, 6, 6), 7, 6);
    s = ready(s, 8, 6, 'glowgrain');
    const r = runBatch(s, harvestAllActions(s));
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual([
      'Harvest 3 tiles: +8 🥔 Spudroot, +5 🌾 Glowgrain',
    ]);
  });

  // Fills the silo so exactly `free` units of space remain (capacity 110).
  const fill = (s: GameState, free: number): GameState => {
    const held = Object.values(s.silo).reduce<number>((a, b) => a + (b ?? 0), 0);
    return { ...s, silo: { ...s.silo, fencePart: 110 - free - held } };
  };

  it('reports crops left in the field when storage fills up', () => {
    let s = fill(newGame(1), 4);
    s = ready(ready(s, 6, 6), 7, 6);
    const r = runBatch(s, harvestAllActions(s));
    expect(r.done).toHaveLength(1);
    expect(r.failed).toHaveLength(1);
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual([
      'Harvest 1 tile: +4 🥔 Spudroot',
      '1 crop left in field: storage full',
    ]);
  });

  it('reports units lost when a harvest only partly fits', () => {
    let s = fill(newGame(1), 3);
    s = ready(s, 6, 6);
    const r = runBatch(s, harvestAllActions(s));
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual([
      'Harvest 1 tile: +3 🥔 Spudroot',
      '1 unit lost: storage full',
    ]);
  });

  it('summarises planting, seeds used, skipped tiles and cash', () => {
    const s = newGame(1);
    const r = runBatch(s, plantAllActions(s, 'spudroot'));
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual([
      'Plant 4 tiles',
      'Seeds used: 4 🥔',
      '10 skipped (no seeds)',
    ]);
  });

  it('bulk demolish of a full silo is skipped with the storage reason', () => {
    let s = withTile(newGame(1), 6, 6, { kind: 'structure', structure: { type: 'fence', hp: 30 } });
    s = { ...s, silo: { fencePart: 50 } };
    const r = runBatch(s, demolishActions(s, [{ x: 6, y: 6 }, { x: 8, y: 7 }]));
    expect(r.failed).toEqual([{ action: { type: 'demolish', x: 8, y: 7 }, error: 'Storage too full: empty it first' }]);
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toContain('1 skipped (storage too full: empty it first)');
  });

  it('summarises clearing with a cash line using a real minus sign', () => {
    const s = newGame(1);
    const acts = clearActions(s, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }]);
    const r = runBatch(s, acts);
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual(['Clear 3 tiles', `Cash −${3 * config.clearCost}`]);
  });

  it('summarises building (parts used), repairing (kits used) and selling', () => {
    let s = newGame(1);
    let r = runBatch(s, buildActions(s, [{ x: 6, y: 6 }], 'turret'));
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual(['Build 1 🔫 turret', 'Parts used: 1 🔫 turret kit']);
    s = { ...s, silo: { ...s.silo, repairKit: 2 } };
    s = withTile(s, 6, 6, { kind: 'structure', structure: { type: 'fence', hp: 5 } });
    r = runBatch(s, repairAllActions(s));
    expect(summarizeBatch(s, r.state, r.done, r.failed).lines).toEqual(['Repair 1 structure', 'Repair kits used: 1']);
    s = { ...s, silo: { ...s.silo, spudroot: 10 } };
    r = runBatch(s, sellAllProduceActions(s));
    const lines = summarizeBatch(s, r.state, r.done, r.failed).lines;
    expect(lines[0]).toBe('Sell: 10 🥔 Spudroot');
    expect(lines[1]).toMatch(/^Cash \+\d/);
  });

  it('says so when nothing can be done', () => {
    const s = newGame(1);
    expect(summarizeBatch(s, s, [], []).lines).toEqual(['Nothing to do']);
  });

  it('preview equals commit: re-running on the same state gives the identical result and lines', () => {
    let s = newGame(3);
    s = ready(ready(s, 6, 6), 9, 9, 'glowgrain');
    const acts = harvestAllActions(s);
    const preview = runBatch(s, acts);
    const commit = runBatch(s, acts);
    expect(commit).toEqual(preview);
    expect(summarizeBatch(s, commit.state, commit.done, commit.failed)).toEqual(
      summarizeBatch(s, preview.state, preview.done, preview.failed),
    );
  });
});
