import type { Shot } from '../core/state';

export type Pt = [number, number];

/** Zig-zag segments per drone zap and their sideways swing, in tiles. */
const ZAP_SEGMENTS = 6;
const ZAP_SWING = 0.18;
/** Fraction of the way from the farmer to the target that the pitchfork jab reaches. */
const JAB_REACH = 0.6;

/** Where an alien sent away by a Flare glides to: one tile past the nearest map edge (ties: left, right, top, bottom). */
export function fleeTarget(x: number, y: number, w: number, h: number): Pt {
  const options: [number, Pt][] = [
    [x, [-1, y]],
    [w - 1 - x, [w, y]],
    [y, [x, -1]],
    [h - 1 - y, [x, h]],
  ];
  let best = options[0]!;
  for (const o of options) if (o[0] < best[0]) best = o;
  return best[1];
}

/**
 * Tracer polyline for a shot in tile units (tile centres at x + 0.5). Turret/neighbour: a straight
 * line. Drone: a zig-zag zap. Farmer: a short jab from the farmer toward the target. Pure.
 */
export function shotPath(shot: Shot): Pt[] {
  const a: Pt = [shot.from[0] + 0.5, shot.from[1] + 0.5];
  const b: Pt = [shot.to[0] + 0.5, shot.to[1] + 0.5];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (shot.kind === 'farmer') return [a, [a[0] + dx * JAB_REACH, a[1] + dy * JAB_REACH]];
  if (shot.kind !== 'drone') return [a, b];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts: Pt[] = [a];
  for (let i = 1; i < ZAP_SEGMENTS; i++) {
    const t = i / ZAP_SEGMENTS;
    const side = i % 2 === 0 ? -ZAP_SWING : ZAP_SWING;
    pts.push([a[0] + dx * t + nx * side, a[1] + dy * t + ny * side]);
  }
  pts.push(b);
  return pts;
}
