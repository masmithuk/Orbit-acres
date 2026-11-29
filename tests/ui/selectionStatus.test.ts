import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { tick } from '../../src/core/tick';
import { withTile } from '../../src/core/farm';
import { config } from '../../src/core/config';
import { selectionStatus } from '../../src/ui/bulkBar';
import type { GameState } from '../../src/core/state';

const tiles = [{ x: 6, y: 6 }, { x: 7, y: 6 }, { x: 8, y: 6 }];
const planted = (growth: number): GameState => {
  let s: GameState = { ...newGame(1), silo: {} };
  for (const t of tiles) s = withTile(s, t.x, t.y, { kind: 'plot', crop: { id: 'spudroot', growth, ready: false, daysReady: 0 } });
  return s;
};

describe('selectionStatus', () => {
  it('growing crops show days to ready from config', () => {
    const left = config.crops.spudroot.growDays - 1;
    expect(selectionStatus(planted(1), tiles)).toEqual([`3 growing: ready in ${left} day${left === 1 ? '' : 's'}`]);
  });

  it('changes every day with no seeds held, through ready and rot (never a static line)', () => {
    let s = planted(0);
    const seen: string[] = [selectionStatus(s, tiles).join(' · ')];
    for (let i = 0; i < config.crops.spudroot.growDays + config.rotAfterDays + 1 && s.battle === null; i++) {
      s = tick(s).state;
      seen.push(selectionStatus(s, tiles).join(' · '));
    }
    expect(seen.length).toBeGreaterThan(3);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    expect(seen.some((l) => l.includes('3 ready'))).toBe(true);
  });

  it('reports empty tiles with/without seeds, wild and structures', () => {
    let s: GameState = { ...newGame(1), silo: {} };
    s = withTile(s, 9, 9, { kind: 'structure', structure: { type: 'fence', hp: 3 } });
    const t = [{ x: 6, y: 6 }, { x: 5, y: 6 }, { x: 9, y: 9 }];
    const line = selectionStatus(s, t).join(' · ');
    expect(line).toContain('1 empty (no seeds held)');
    expect(line).toContain('1 wild');
    expect(line).toContain('fence 3/');
    expect(selectionStatus({ ...s, silo: { 'seed:spudroot': 2 } }, t).join(' · ')).toContain('1 empty');
    expect(selectionStatus({ ...s, silo: { 'seed:spudroot': 2 } }, t).join(' · ')).not.toContain('no seeds');
  });
});

describe('selectionStatus single tile', () => {
  const one = [{ x: 6, y: 6 }];
  it('shows live status for one tile each day', () => {
    let s = planted(0);
    expect(selectionStatus(s, one)).toEqual([`1 growing: ready in ${config.crops.spudroot.growDays} days`]);
    s = tick(s).state;
    expect(selectionStatus(s, one)[0]).toContain(`ready in ${config.crops.spudroot.growDays - 1} day`);
    for (let i = 0; i < config.crops.spudroot.growDays - 1; i++) s = tick(s).state;
    expect(selectionStatus(s, one)).toEqual([`1 ready (rots in ${config.rotAfterDays} days)`]);
    s = tick(s).state;
    expect(selectionStatus(s, one)).toEqual([`1 ready (rots in ${config.rotAfterDays - 1} days)`]);
  });
  it('empty tile without seeds and a lone structure', () => {
    const s: GameState = withTile({ ...newGame(1), silo: {} }, 9, 9, { kind: 'structure', structure: { type: 'fence', hp: 3 } });
    expect(selectionStatus(s, one)).toEqual(['1 empty (no seeds held)']);
    expect(selectionStatus(s, [{ x: 9, y: 9 }])[0]).toMatch(/^fence 3\/\d+ hp$/);
  });
});
