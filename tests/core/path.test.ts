import { describe, it, expect } from 'vitest';
import { findPath } from '../../src/core/path';
import type { GameMap, Tile } from '../../src/core/state';

/** '.' wild, 'c' cleared, 'p' plot, 'F' fence, 'T' turret, 'H' farmhouse */
function mk(rows: string[]): GameMap {
  const tiles: Tile[] = [];
  for (const row of rows)
    for (const ch of row) {
      if (ch === '.') tiles.push({ kind: 'wild' });
      else if (ch === 'c') tiles.push({ kind: 'cleared' });
      else if (ch === 'p') tiles.push({ kind: 'plot' });
      else if (ch === 'F') tiles.push({ kind: 'structure', structure: { type: 'fence', hp: 30 } });
      else if (ch === 'T') tiles.push({ kind: 'structure', structure: { type: 'turret', hp: 40 } });
      else tiles.push({ kind: 'structure', structure: { type: 'farmhouse', hp: 100 } });
    }
  return { w: (rows[0] as string).length, h: rows.length, tiles };
}
const no = { passFences: false };

describe('findPath', () => {
  it('includes start and target; start===target is a single tile', () => {
    expect(findPath(mk(['...']), [0, 0], [[2, 0]], no)).toEqual([[0, 0], [1, 0], [2, 0]]);
    expect(findPath(mk(['...']), [1, 0], [[1, 0]], no)).toEqual([[1, 0]]);
  });
  it('goes around a wall by the shortest route, N,E,S,W tie-break', () => {
    const m = mk(['...', 'FF.', '...']);
    expect(findPath(m, [0, 0], [[0, 2]], no)).toEqual([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2]]);
  });
  it('deterministic tie-break prefers N then E then S then W', () => {
    const m = mk(['...', '...', '...']);
    expect(findPath(m, [0, 2], [[2, 0]], no)).toEqual([[0, 2], [0, 1], [0, 0], [1, 0], [2, 0]]);
  });
  it('plots are walkable and a structure target is enterable', () => {
    const m = mk(['pH']);
    expect(findPath(m, [0, 0], [[1, 0]], no)).toEqual([[0, 0], [1, 0]]);
  });
  it('fully walled: null without passFences, path through fence with it', () => {
    const m = mk(['.F.', '.F.', '.F.']);
    expect(findPath(m, [0, 1], [[2, 1]], no)).toBeNull();
    expect(findPath(m, [0, 1], [[2, 1]], { passFences: true })).toEqual([[0, 1], [1, 1], [2, 1]]);
  });
  it('passFences does not pass non-fence structures', () => {
    const m = mk(['.T.']);
    expect(findPath(m, [0, 0], [[2, 0]], { passFences: true })).toBeNull();
  });
  it('picks the nearest of several targets', () => {
    expect(findPath(mk(['.....']), [2, 0], [[0, 0], [3, 0]], no)).toEqual([[2, 0], [3, 0]]);
  });
  it('out of bounds is never walkable; bad start or target gives null', () => {
    const m = mk(['..']);
    expect(findPath(m, [-1, 0], [[1, 0]], no)).toBeNull();
    expect(findPath(m, [0, 0], [[5, 0]], no)).toBeNull();
    expect(findPath(m, [0, 0], [], no)).toBeNull();
  });
});
