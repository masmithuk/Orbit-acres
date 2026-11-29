import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { paint, selectAllCleared, selectionTiles, toggle } from '../../src/ui/selection';

describe('selection', () => {
  it('toggle adds then removes, without mutating the input', () => {
    const empty = new Set<number>();
    const one = toggle(empty, 5);
    expect([...one]).toEqual([5]);
    expect(empty.size).toBe(0);
    expect(toggle(one, 5).size).toBe(0);
  });

  it('paint add/remove is idempotent and returns the same set when nothing changes', () => {
    const s = new Set([1, 2]);
    expect(paint(s, 2, 'add')).toBe(s);
    expect(paint(s, 3, 'remove')).toBe(s);
    expect([...paint(s, 3, 'add')].sort()).toEqual([1, 2, 3]);
    expect([...paint(s, 1, 'remove')]).toEqual([2]);
  });

  it('selectAllCleared picks every cleared tile (not wild, farmhouse or silo)', () => {
    const sel = selectAllCleared(newGame(1));
    expect(sel.size).toBe(14);
    expect(sel.has(7 * 16 + 7)).toBe(false);
    expect(sel.has(6 * 16 + 6)).toBe(true);
  });

  it('selectionTiles converts indices to y-major positions', () => {
    expect(selectionTiles(new Set([2 * 16 + 1, 3, 16]), 16)).toEqual([
      { x: 3, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 2 },
    ]);
  });
});
