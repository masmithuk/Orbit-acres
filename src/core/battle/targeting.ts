import { config } from '../config';
import { tileAt } from '../farm';
import { findPath, type XY } from '../path';
import type { Alien, AlienType, GameMap, Tile } from '../state';

type TargetKind = 'crop' | 'silo' | 'farmhouse';

/** Target preference per alien type, first non-empty (reachable) group wins. */
const PRIORITY: Record<AlienType, TargetKind[]> = {
  grunt: ['crop', 'silo', 'farmhouse'],
  raider: ['silo', 'farmhouse'],
  flyer: ['crop', 'farmhouse'],
};

function kindOf(t: Tile | undefined): TargetKind | null {
  if (!t) return null;
  if (t.kind === 'plot' && t.crop) return 'crop';
  const s = t.structure?.type;
  return s === 'silo' || s === 'farmhouse' ? s : null;
}

/** What this alien would attack on tile `t`, or null if nothing it targets. */
export function targetKindFor(type: AlienType, t: Tile | undefined): TargetKind | null {
  const k = kindOf(t);
  return k && PRIORITY[type].includes(k) ? k : null;
}

/** The alien's current target tile: end of its path, or where it stands. */
export function targetOf(a: Alien): XY {
  return a.path[a.path.length - 1] ?? [a.x, a.y];
}

export function hasValidTarget(map: GameMap, a: Alien): boolean {
  const [x, y] = targetOf(a);
  return targetKindFor(a.type, tileAt(map, x, y)) !== null;
}

/** All tiles of a kind, in index order (y*w+x). */
function tilesOfKind(map: GameMap, kind: TargetKind): XY[] {
  const out: XY[] = [];
  map.tiles.forEach((t, i) => {
    if (kindOf(t) === kind) out.push([i % map.w, Math.floor(i / map.w)]);
  });
  return out;
}

/** One flyer-style step toward `to`: reduce the larger axis gap first, x on ties. */
export function stepToward(from: XY, to: XY): XY {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  if (dx !== 0 && Math.abs(dx) >= Math.abs(dy)) return [from[0] + Math.sign(dx), from[1]];
  if (dy !== 0) return [from[0], from[1] + Math.sign(dy)];
  return from;
}

export const manhattan = (a: XY, b: XY) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

function flyerPath(from: XY, cands: XY[]): XY[] {
  let best = cands[0];
  if (!best || !Number.isInteger(from[0]) || !Number.isInteger(from[1])) return [];
  for (const c of cands) if (manhattan(from, c) < manhattan(from, best)) best = c;
  const path: XY[] = [];
  for (let p = from; p[0] !== best[0] || p[1] !== best[1]; ) {
    p = stepToward(p, best);
    path.push(p);
  }
  return path;
}

/**
 * BFS-nearest candidate (ties → lower tile index); fence-free route preferred,
 * else a route through fences. Returns the path without the start tile.
 */
function groundPath(map: GameMap, from: XY, cands: XY[]): XY[] | null {
  for (const passFences of [false, true]) {
    const nearest = findPath(map, from, cands, { passFences });
    if (!nearest) continue;
    if (cands.length > 1) {
      for (const c of cands) {
        const p = findPath(map, from, [c], { passFences });
        if (p && p.length === nearest.length) return p.slice(1);
      }
    }
    return nearest.slice(1);
  }
  return null;
}

/** Fresh path to the alien's preferred target; [] if nothing is reachable. */
export function retarget(map: GameMap, a: Alien): XY[] {
  const from: XY = [a.x, a.y];
  const flies = config.aliens[a.type].flies;
  for (const kind of PRIORITY[a.type]) {
    const cands = tilesOfKind(map, kind);
    if (cands.length === 0) continue;
    const path = flies ? flyerPath(from, cands) : groundPath(map, from, cands);
    if (path) return path;
  }
  return [];
}
