import { describe, it, expect } from 'vitest';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { ERR_LANDING_ZONE, inLandingZone, withTile } from '../../src/core/farm';
import { newGame } from '../../src/core/newGame';
import { resolveBattle, startBattle } from '../../src/core/battle';
import { actionsForTile, demolishBlockedReason, unusableReasons, LANDING_NOTE } from '../../src/ui/contextActions';
import { buildActions, clearActions, plantActions } from '../../src/core/batch';
import type { AlienType, GameState, Tile } from '../../src/core/state';

const ring = (s: GameState): [number, number][] => {
  const out: [number, number][] = [];
  for (let y = 0; y < s.map.h; y++) for (let x = 0; x < s.map.w; x++) if (inLandingZone(s.map, x, y)) out.push([x, y]);
  return out;
};
const wave = (s: GameState, aliens: { type: AlienType; count: number }[]): GameState => ({ ...s, nextWave: { ...s.nextWave, aliens } });
const rich = (s: GameState): GameState => ({ ...s, cash: 10_000, silo: { ...s.silo, fencePart: 5, turretKit: 5, 'seed:spudroot': 5 } });

describe('landing zone (UAT12)', () => {
  it('config.map.landingRing is 1 and the ring is exactly the outer edge', () => {
    expect(config.map.landingRing).toBe(1);
    const s = newGame(1);
    const { w, h } = s.map;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        expect(inLandingZone(s.map, x, y)).toBe(x < 1 || y < 1 || x >= w - 1 || y >= h - 1);
      }
    }
    expect(ring(s)).toHaveLength(2 * w + 2 * h - 4);
  });

  it('clear, plant and build on the ring fail with the landing-zone error and never mutate', () => {
    let s = rich(newGame(1));
    s = withTile(s, 0, 5, { kind: 'cleared' }); // a cleared ring tile (e.g. an old save)
    const before = JSON.stringify(s);
    expect(apply(s, { type: 'clear', x: 15, y: 3 })).toEqual({ ok: false, error: ERR_LANDING_ZONE });
    expect(apply(s, { type: 'plant', x: 0, y: 5, crop: 'spudroot' })).toEqual({ ok: false, error: ERR_LANDING_ZONE });
    expect(apply(s, { type: 'build', x: 0, y: 5, structure: 'fence' })).toEqual({ ok: false, error: ERR_LANDING_ZONE });
    expect(ERR_LANDING_ZONE).toBe("Landing zone: can't build here");
    expect(JSON.stringify(s)).toBe(before);
  });

  it('just inside the ring is still buildable', () => {
    const s = rich(newGame(1));
    expect(apply(s, { type: 'clear', x: 1, y: 1 }).ok).toBe(true);
  });

  it('actionsForTile offers no clear/plant/build on the ring; the panel explains why', () => {
    let s = rich(newGame(1));
    s = withTile(s, 0, 5, { kind: 'cleared' });
    for (const [x, y] of [[0, 0], [0, 5], [15, 15]] as const) {
      expect(actionsForTile(s, x, y)).toEqual([]);
      expect(unusableReasons(s, x, y)).toEqual([LANDING_NOTE]);
    }
    expect(LANDING_NOTE).toBe('Landing zone — aliens land here');
  });

  it('old-save ring structures and crops still offer harvest, repair and demolish', () => {
    let s: GameState = { ...rich(newGame(1)), silo: { repairKit: 2 } };
    s = withTile(s, 3, 0, { kind: 'structure', structure: { type: 'fence', hp: 1 } });
    s = withTile(s, 0, 4, { kind: 'plot', crop: { id: 'spudroot', growth: 3, ready: true, daysReady: 0 } });
    expect(actionsForTile(s, 3, 0).map((a) => a.type)).toEqual(['repair', 'demolish']);
    expect(actionsForTile(s, 0, 4).map((a) => a.type)).toEqual(['harvest']);
    expect(apply(s, { type: 'demolish', x: 3, y: 0 }).ok).toBe(true);
    expect(apply(s, { type: 'repair', x: 3, y: 0 }).ok).toBe(true);
    expect(apply(s, { type: 'harvest', x: 0, y: 4 }).ok).toBe(true);
  });

  it('a full old-save ring silo explains why it cannot be demolished', () => {
    let s = newGame(1);
    s = withTile(s, 2, 0, { kind: 'structure', structure: { type: 'silo', hp: 60 } });
    s = { ...s, silo: { spudroot: 150 } };
    expect(demolishBlockedReason(s, 2, 0)).toBe('Storage too full: empty it first');
  });

  it('batch clear/plant/build actions skip ring tiles', () => {
    let s = rich(newGame(1));
    s = withTile(s, 0, 5, { kind: 'cleared' });
    s = withTile(s, 1, 5, { kind: 'cleared' });
    const tiles = [{ x: 0, y: 3 }, { x: 1, y: 3 }, { x: 0, y: 5 }, { x: 1, y: 5 }];
    expect(clearActions(s, tiles)).toEqual([{ type: 'clear', x: 1, y: 3 }]);
    expect(plantActions(s, tiles, 'spudroot')).toEqual([{ type: 'plant', x: 1, y: 5, crop: 'spudroot' }]);
    expect(buildActions(s, tiles, 'fence')).toEqual([{ type: 'build', x: 1, y: 5, structure: 'fence' }]);
  });

  it('newGame start area is untouched and entirely off the ring', () => {
    const s = newGame(7);
    const a = config.startArea;
    for (let y = a.y0; y <= a.y1; y++) {
      for (let x = a.x0; x <= a.x1; x++) {
        expect(inLandingZone(s.map, x, y)).toBe(false);
        expect(s.map.tiles[y * s.map.w + x]?.kind).not.toBe('wild');
      }
    }
    for (const [x, y] of ring(s)) expect(s.map.tiles[y * s.map.w + x]?.kind).toBe('wild');
  });

  it('aliens always spawn on the ring, for many seeds and big waves', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = startBattle(wave(newGame(seed), [{ type: 'grunt', count: 20 }, { type: 'flyer', count: 10 }, { type: 'raider', count: 5 }]));
      for (const al of s.battle!.aliens) expect(inLandingZone(s.map, al.x, al.y)).toBe(true);
    }
  });

  it('grandfathered ring structures are kept; free ring tiles are used first', () => {
    let s = newGame(3);
    const r = ring(s);
    const fence: Tile = { kind: 'structure', structure: { type: 'fence', hp: 30 } };
    // Build over all ring tiles but two.
    for (const [x, y] of r.slice(2)) s = withTile(s, x, y, fence);
    const b = startBattle(wave(s, [{ type: 'grunt', count: 2 }]));
    expect(b.map).toBe(s.map);
    const spots = b.battle!.aliens.map((a) => `${a.x},${a.y}`).sort();
    expect(spots).toEqual(r.slice(0, 2).map(([x, y]) => `${x},${y}`).sort());
  });

  it('no free ring tile: falls back to breach spawn on the ring and never throws', () => {
    let s = newGame(4);
    for (const [x, y] of ring(s)) s = withTile(s, x, y, { kind: 'structure', structure: { type: 'turret', hp: 40 } });
    const b = startBattle(wave(s, [{ type: 'grunt', count: 3 }]));
    expect(b.battle!.aliens).toHaveLength(3);
    for (const al of b.battle!.aliens) expect(inLandingZone(b.map, al.x, al.y)).toBe(true);
    expect(() => resolveBattle(b)).not.toThrow();
  });
});
