import { tileAt } from './farm';
import type { GameMap } from './state';

export type XY = [number, number];

/** Neighbour order is fixed for determinism: N, E, S, W. */
const DIRS: XY[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/**
 * BFS shortest path from `from` to the nearest of `targets`, including both ends.
 * Wild, cleared and plot tiles are walkable; structures block unless `passFences`
 * is set and the structure is a fence. A target tile is always enterable.
 * Returns null if unreachable or `from` is out of bounds.
 */
export function findPath(
  map: GameMap,
  from: XY,
  targets: XY[],
  opts: { passFences: boolean },
): XY[] | null {
  if (!tileAt(map, from[0], from[1])) return null;
  const goals = new Set(targets.filter(([x, y]) => tileAt(map, x, y)).map(([x, y]) => y * map.w + x));
  if (goals.size === 0) return null;
  const start = from[1] * map.w + from[0];
  const prev = new Map<number, number>([[start, -1]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] as number;
    if (goals.has(cur)) {
      const path: XY[] = [];
      for (let i = cur; i !== -1; i = prev.get(i) as number) path.push([i % map.w, Math.floor(i / map.w)]);
      return path.reverse();
    }
    const cx = cur % map.w;
    const cy = Math.floor(cur / map.w);
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      const t = tileAt(map, nx, ny);
      if (!t) continue;
      const ni = ny * map.w + nx;
      if (prev.has(ni)) continue;
      const blocked =
        t.kind === 'structure' && !(opts.passFences && t.structure?.type === 'fence') && !goals.has(ni);
      if (blocked) continue;
      prev.set(ni, cur);
      queue.push(ni);
    }
  }
  return null;
}
