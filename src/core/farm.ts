import { config } from './config';
import { ERR_SILO_FULL, siloCapacity, siloUsed } from './storage';
import { techModifiers } from './tech';
import type { Action, CropId, GameEvent, GameMap, GameState, Result, Tile } from './state';

export function tileAt(map: GameMap, x: number, y: number): Tile | undefined {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return undefined;
  if (x < 0 || y < 0 || x >= map.w || y >= map.h) return undefined;
  return map.tiles[y * map.w + x];
}

/** Returns a new state with tile (x,y) replaced; input is untouched. */
export function withTile(state: GameState, x: number, y: number, tile: Tile): GameState {
  const tiles = state.map.tiles.slice();
  tiles[y * state.map.w + x] = tile;
  return { ...state, map: { ...state.map, tiles } };
}

/** Appends a player-facing message, keeping the last 20. */
export function addLog(state: GameState, msg: string): GameState {
  return { ...state, log: [...state.log, msg].slice(-20) };
}

const fail = (error: string): Result => ({ ok: false, error });

export const ERR_LANDING_ZONE = "Landing zone: can't build here";

/** True for tiles in the outer Landing zone ring (`config.map.landingRing` tiles wide), where aliens land. */
export function inLandingZone(map: GameMap, x: number, y: number): boolean {
  const r = config.map.landingRing;
  return x < r || y < r || x >= map.w - r || y >= map.h - r;
}

export function clearTile(state: GameState, a: Extract<Action, { type: 'clear' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (inLandingZone(state.map, a.x, a.y)) return fail(ERR_LANDING_ZONE);
  if (t.kind !== 'wild') return fail('Tile is not wild');
  const cost = config.clearCost * techModifiers(state).clearCostMult;
  if (state.cash < cost) return fail('Not enough cash');
  const next = withTile({ ...state, cash: state.cash - cost }, a.x, a.y, { kind: 'cleared' });
  return { ok: true, state: next };
}

export function plant(state: GameState, a: Extract<Action, { type: 'plant' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (inLandingZone(state.map, a.x, a.y)) return fail(ERR_LANDING_ZONE);
  const crop = config.crops[a.crop] as (typeof config.crops)[CropId] | undefined;
  if (!crop) return fail('Unknown crop');
  if (t.kind !== 'cleared') return fail('Tile must be cleared');
  if (a.crop === 'voidmelon' && !techModifiers(state).voidmelon) return fail('Requires research');
  const seedKey = `seed:${a.crop}` as const;
  const have = state.silo[seedKey] ?? 0;
  if (have < 1) return fail('No seeds');
  const next = withTile(
    { ...state, silo: { ...state.silo, [seedKey]: have - 1 } },
    a.x,
    a.y,
    { kind: 'plot', crop: { id: a.crop, growth: 0, ready: false, daysReady: 0 } },
  );
  return { ok: true, state: next };
}

export function harvest(state: GameState, a: Extract<Action, { type: 'harvest' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (t.kind !== 'plot' || !t.crop) return fail('Nothing planted');
  if (!t.crop.ready) return fail('Not ready');
  const id: CropId = t.crop.id;
  const yielded = config.crops[id].yield + techModifiers(state).yieldBonus;
  const space = Math.max(0, siloCapacity(state) - siloUsed(state));
  if (space < 1) return fail(ERR_SILO_FULL);
  const stored = Math.min(yielded, space);
  const lost = yielded - stored;
  let next = withTile(
    { ...state, silo: { ...state.silo, [id]: (state.silo[id] ?? 0) + stored } },
    a.x,
    a.y,
    { kind: 'cleared' },
  );
  if (lost > 0) next = addLog(next, `Silo full: lost ${lost} ${id}.`);
  return { ok: true, state: next };
}

/** One day of crop growth. Does not advance the day counter. */
export function growCrops(state: GameState): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const growDaysDelta = techModifiers(state).growDaysDelta;
  const { w } = state.map;
  const tiles = state.map.tiles.map((t, i): Tile => {
    if (t.kind !== 'plot' || !t.crop) return t;
    const x = i % w;
    const y = Math.floor(i / w);
    const c = t.crop;
    if (c.ready) {
      const daysReady = c.daysReady + 1;
      if (daysReady >= config.rotAfterDays) {
        events.push({ kind: 'cropRotted', x, y });
        return { kind: 'cleared' };
      }
      return { ...t, crop: { ...c, daysReady } };
    }
    const growth = c.growth + 1;
    if (growth >= Math.max(config.techEffects.minGrowDays, config.crops[c.id].growDays + growDaysDelta)) {
      events.push({ kind: 'harvestReady', x, y });
      return { ...t, crop: { ...c, growth, ready: true, daysReady: 0 } };
    }
    return { ...t, crop: { ...c, growth } };
  });
  return { state: { ...state, map: { ...state.map, tiles } }, events };
}
