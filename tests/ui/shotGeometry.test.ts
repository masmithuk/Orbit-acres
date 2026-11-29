import { describe, it, expect } from 'vitest';
import { fleeTarget, shotPath } from '../../src/view/shotGeometry';
import type { Shot } from '../../src/core/state';

const shot = (kind: Shot['kind'], from: [number, number], to: [number, number]): Shot => ({ from, to, kind, targetId: 1, killed: false });

describe('shotPath (UAT12 tracers, tile units, centre to centre)', () => {
  it('turret and neighbour: straight line between tile centres', () => {
    expect(shotPath(shot('turret', [3, 3], [3, 5]))).toEqual([[3.5, 3.5], [3.5, 5.5]]);
    expect(shotPath(shot('neighbour', [7, 7], [9, 7]))).toEqual([[7.5, 7.5], [9.5, 7.5]]);
  });

  it('drone: a zig-zag that starts and ends on the centres and wanders off the straight line', () => {
    const pts = shotPath(shot('drone', [2, 2], [6, 2]));
    expect(pts.length).toBeGreaterThan(3);
    expect(pts[0]).toEqual([2.5, 2.5]);
    expect(pts[pts.length - 1]).toEqual([6.5, 2.5]);
    expect(pts.some(([, y]) => Math.abs(y - 2.5) > 0.05)).toBe(true);
    for (const [x] of pts) expect(x).toBeGreaterThanOrEqual(2.5);
  });

  it('farmer: a short jab from the farmer most of the way toward the target', () => {
    const [a, b] = shotPath(shot('farmer', [7, 7], [8, 7]));
    expect(a).toEqual([7.5, 7.5]);
    expect(b![0]).toBeGreaterThan(7.5);
    expect(b![0]).toBeLessThan(8.5);
    expect(b![1]).toBe(7.5);
  });

  it('same tile: degenerate but finite', () => {
    for (const k of ['turret', 'drone', 'neighbour', 'farmer'] as const) {
      for (const [x, y] of shotPath(shot(k, [4, 4], [4, 4]))) {
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      }
    }
  });
});

describe('fleeTarget (UAT12 flare leavers)', () => {
  it('heads one tile past the nearest map edge, keeping the other axis', () => {
    expect(fleeTarget(1, 7, 16, 16)).toEqual([-1, 7]);
    expect(fleeTarget(14, 6, 16, 16)).toEqual([16, 6]);
    expect(fleeTarget(7, 2, 16, 16)).toEqual([7, -1]);
    expect(fleeTarget(8, 13, 16, 16)).toEqual([8, 16]);
  });
});
