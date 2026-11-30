import { apply } from './apply';
import { config } from './config';
import { inLandingZone, tileAt } from './farm';
import { levelOf, maxHp } from './structures';
import type { Action, CropId, GameState, StructureType } from './state';

export { summarizeBatch } from './batchSummary';

export interface TilePos {
  x: number;
  y: number;
}
export interface BatchResult {
  state: GameState;
  done: Action[];
  failed: { action: Action; error: string }[];
}

/**
 * Applies `actions` in order, skipping the ones that fail. Pure: `state` is never mutated, and the
 * same state + actions always give a deep-equal result, so a preview run equals the committing run.
 */
export function runBatch(state: GameState, actions: Action[]): BatchResult {
  let cur = state;
  const done: Action[] = [];
  const failed: BatchResult['failed'] = [];
  for (const action of actions) {
    const r = apply(cur, action);
    if (r.ok) {
      cur = r.state;
      done.push(action);
    } else failed.push({ action, error: r.error });
  }
  return { state: cur, done, failed };
}

// ---- builders (deterministic tile order: y-major, then x) ---------------------------------------

const byTileOrder = (a: TilePos, b: TilePos): number => a.y - b.y || a.x - b.x;

function allTiles(state: GameState): TilePos[] {
  const { w, h } = state.map;
  const out: TilePos[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push({ x, y });
  return out;
}

/** Tiles (deduplicated, y-major) for which `keep` holds on the tile record. */
function pick(state: GameState, tiles: TilePos[], keep: (t: NonNullable<ReturnType<typeof tileAt>>, p: TilePos) => boolean): TilePos[] {
  const seen = new Set<string>();
  return tiles
    .filter((p) => {
      const key = `${p.x},${p.y}`;
      if (seen.has(key)) return false;
      seen.add(key);
      const t = tileAt(state.map, p.x, p.y);
      return t !== undefined && keep(t, p);
    })
    .sort(byTileOrder);
}

/** Clear/plant/build are never offered in the Landing zone. */
const buildable = (state: GameState, p: TilePos) => !inLandingZone(state.map, p.x, p.y);

export function clearActions(state: GameState, tiles: TilePos[]): Action[] {
  return pick(state, tiles, (t, p) => t.kind === 'wild' && buildable(state, p)).map(({ x, y }) => ({ type: 'clear', x, y }));
}

export function plantActions(state: GameState, tiles: TilePos[], crop: CropId): Action[] {
  return pick(state, tiles, (t, p) => t.kind === 'cleared' && buildable(state, p)).map(({ x, y }) => ({ type: 'plant', x, y, crop }));
}

export function buildActions(state: GameState, tiles: TilePos[], structure: StructureType): Action[] {
  return pick(state, tiles, (t, p) => t.kind === 'cleared' && buildable(state, p)).map(({ x, y }) => ({ type: 'build', x, y, structure }));
}

export function harvestActions(state: GameState, tiles: TilePos[]): Action[] {
  return pick(state, tiles, (t) => t.kind === 'plot' && t.crop?.ready === true).map(({ x, y }) => ({ type: 'harvest', x, y }));
}

/** Damaged structures among `tiles`: the farmhouse first, then tile order. */
export function repairActions(state: GameState, tiles: TilePos[]): Action[] {
  const damaged = pick(state, tiles, (t) => t.structure !== undefined && t.structure.hp < maxHp(state, t.structure.type, levelOf(t.structure)));
  const isHouse = (p: TilePos) => tileAt(state.map, p.x, p.y)?.structure?.type === 'farmhouse';
  return [...damaged.filter(isHouse), ...damaged.filter((p) => !isHouse(p))].map(({ x, y }) => ({ type: 'repair', x, y }));
}

/** Structures among `tiles` that can be demolished (those built from a part, silos included; not the farmhouse). */
export function demolishActions(state: GameState, tiles: TilePos[]): Action[] {
  return pick(state, tiles, (t) => t.kind === 'structure' && t.structure !== undefined && !!config.structures[t.structure.type].part)
    .map(({ x, y }) => ({ type: 'demolish', x, y }));
}

export const harvestAllActions = (state: GameState): Action[] => harvestActions(state, allTiles(state));
/** One plant per cleared tile; the batch stops planting (skips) once seeds run out. */
export const plantAllActions = (state: GameState, crop: CropId): Action[] => plantActions(state, allTiles(state), crop);
export const repairAllActions = (state: GameState): Action[] => repairActions(state, allTiles(state));

/** One sell per held crop good (whole stock), in config crop order. Seeds and parts are never sold. */
export function sellAllProduceActions(state: GameState): Action[] {
  return (Object.keys(config.crops) as CropId[])
    .filter((c) => (state.silo[c] ?? 0) > 0)
    .map((good) => ({ type: 'sell', good, qty: state.silo[good] ?? 0 }));
}
