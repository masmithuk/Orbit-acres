import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { withTile } from '../../src/core/farm';
import { config } from '../../src/core/config';
import { barOptions, selectionOptions } from '../../src/ui/bulkBar';
import type { GameState } from '../../src/core/state';

const ready = (s: GameState, x: number, y: number): GameState =>
  withTile(s, x, y, { kind: 'plot', crop: { id: 'spudroot', growth: 9, ready: true, daysReady: 0 } });
const labels = (o: { label: string }[]) => o.map((x) => x.label);

describe('barOptions', () => {
  it('fresh game: only Plant all (max = seeds), nothing to harvest, repair or sell', () => {
    const o = barOptions(newGame(1));
    expect(labels(o)).toEqual(['Plant all ▾']);
    expect(labels(o[0]!.items!)).toEqual(['🥔 Spudroot (max 4)']);
  });

  it('shows counts for harvest, repair and sell when they apply', () => {
    let s = ready(ready(newGame(1), 6, 6), 7, 6);
    s = withTile(s, 9, 9, { kind: 'structure', structure: { type: 'fence', hp: 3 } });
    s = { ...s, silo: { ...s.silo, glowgrain: 3, repairKit: 1 } };
    expect(labels(barOptions(s))).toEqual(['Harvest all (2)', 'Plant all ▾', 'Repair all (1)', 'Sell all produce']);
  });

  it('plant max is capped by cleared tiles, and the menu disappears with no seeds', () => {
    let s: GameState = { ...newGame(1), silo: { 'seed:spudroot': 100 } };
    expect(labels(barOptions(s)[0]!.items!)).toEqual(['🥔 Spudroot (max 14)']);
    s = { ...s, silo: {} };
    expect(barOptions(s)).toEqual([]);
  });
});

describe('selectionOptions', () => {
  const tiles = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 6, y: 6 }, { x: 7, y: 6 }, { x: 6, y: 7 }];

  it('is empty for an empty selection', () => {
    expect(selectionOptions(newGame(1), [])).toEqual([]);
  });

  it('offers clear with total cost, plant, build with parts held, and harvest', () => {
    const s = ready(newGame(1), 6, 7);
    const o = selectionOptions(s, tiles);
    expect(labels(o)).toEqual([
      `Clear 2 (${2 * config.clearCost} cash)`,
      'Plant ▾ 2',
      'Build 🔫 turret 2 (1 held)',
      'Harvest 1',
    ]);
    expect(labels(o.find((x) => x.items)!.items!)).toEqual(['🥔 Spudroot (4 seeds)']);
    expect(o.find((x) => x.id === 'sel-clear')!.actions).toHaveLength(2);
  });

  it('offers repair and demolish for structures in the selection', () => {
    let s = withTile(newGame(1), 6, 6, { kind: 'structure', structure: { type: 'fence', hp: 3 } });
    s = withTile(s, 7, 6, { kind: 'structure', structure: { type: 'turret', hp: 40 } });
    expect(labels(selectionOptions(s, tiles))).toEqual([
      `Clear 2 (${2 * config.clearCost} cash)`,
      'Plant ▾ 1',
      'Build 🔫 turret 1 (1 held)',
      'Repair 1',
      'Demolish 2',
    ]);
  });
});

describe('UAT5 carried minors', () => {
  const tiles = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 6, y: 6 }, { x: 7, y: 6 }, { x: 6, y: 7 }];
  it('Clear is limited to affordable tiles, with count and cost in the label', () => {
    const base = newGame(1);
    const s = { ...base, cash: config.clearCost * 1.5 };
    const o = selectionOptions(s, tiles).find((x) => x.id === 'sel-clear')!;
    expect(o.label).toBe(`Clear 1 (${config.clearCost} cash)`);
    expect(o.actions).toHaveLength(1);
  });
  it('Clear is not offered when no tile is affordable', () => {
    const s = { ...newGame(1), cash: config.clearCost - 1 };
    expect(selectionOptions(s, tiles).some((x) => x.id === 'sel-clear')).toBe(false);
  });
  it('Plant count is min(cleared tiles, seeds held)', () => {
    const s: GameState = { ...newGame(1), silo: { 'seed:spudroot': 1 } };
    expect(labels(selectionOptions(s, tiles)).filter((l) => l.startsWith('Plant'))).toEqual(['Plant ▾ 1']);
    expect(selectionOptions(s, tiles).find((x) => x.id === 'sel-plant')!.title).toBe('Plant 1');
  });
});
