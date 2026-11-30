import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { withTile } from '../../src/core/farm';
import { config } from '../../src/core/config';
import { waveIntel } from '../../src/ui/waveIntel';
import { wallClasses } from '../../src/view/GridFarmView';

describe('waveIntel', () => {
  it('start: forecast wave 1 with alien stats, no towers, warning', () => {
    const w = waveIntel(newGame(1));
    expect(w.index).toBe(1);
    expect(w.forecast).toBe(true);
    expect(w.aliens[0]).toMatchObject({ type: 'grunt', hp: config.aliens.grunt.hp, dmg: config.aliens.grunt.dmg });
    expect(w.towers).toEqual([]);
    expect(w.warnings.some((x) => x.includes('No turrets'))).toBe(true);
  });

  it('lists towers with level, next stats and dps totals', () => {
    let s = withTile(newGame(1), 6, 6, { kind: 'structure', structure: { type: 'turret', hp: 40 } });
    s = withTile(s, 9, 9, { kind: 'structure', structure: { type: 'drone', hp: 30, level: 3 } });
    const w = waveIntel(s);
    expect(w.towers).toHaveLength(2);
    expect(w.towers[0]).toMatchObject({ type: 'turret', level: 1, dmg: 6, next: { dmg: 9 } });
    expect(w.towers[1]).toMatchObject({ type: 'drone', level: 3, nextCost: null, next: null });
    expect(w.groundDps).toBe(6);
    expect(w.airDps).toBe(w.towers[1]!.dmg + 3); // drone + turret at half
  });
});

describe('wallClasses', () => {
  it('joins fences on each side', () => {
    let s = newGame(1);
    for (const [x, y] of [[6, 6], [7, 6], [6, 5]] as const) s = withTile(s, x, y, { kind: 'structure', structure: { type: 'fence', hp: 30 } });
    expect(wallClasses(s.map, 6, 6)).toBe(' wall j-n j-e');
    expect(wallClasses(s.map, 7, 6)).toBe(' wall j-w');
    expect(wallClasses(s.map, 8, 6)).toBe('');
  });
});
