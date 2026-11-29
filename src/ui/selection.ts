import type { TilePos } from '../core/batch';
import type { GameState } from '../core/state';

/** Selected tiles as map indices (y*w + x). Treated as immutable: every operation returns a set. */
export type Selection = ReadonlySet<number>;

export function toggle(sel: Selection, i: number): Selection {
  const next = new Set(sel);
  if (!next.delete(i)) next.add(i);
  return next;
}

/** Drag painting: force tile `i` in or out. Returns `sel` itself when nothing changes. */
export function paint(sel: Selection, i: number, mode: 'add' | 'remove'): Selection {
  if (sel.has(i) === (mode === 'add')) return sel;
  const next = new Set(sel);
  if (mode === 'add') next.add(i);
  else next.delete(i);
  return next;
}

export function selectAllCleared(state: GameState): Selection {
  const out = new Set<number>();
  state.map.tiles.forEach((t, i) => {
    if (t.kind === 'cleared') out.add(i);
  });
  return out;
}

/** Selected positions in y-major order. */
export function selectionTiles(sel: Selection, w: number): TilePos[] {
  return [...sel].sort((a, b) => a - b).map((i) => ({ x: i % w, y: Math.floor(i / w) }));
}
