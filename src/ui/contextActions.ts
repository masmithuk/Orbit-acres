import { apply } from '../core/apply';
import { config } from '../core/config';
import { inLandingZone } from '../core/farm';
import { techModifiers } from '../core/tech';
import type { Action, CropId, GameState, GoodId, StructureType } from '../core/state';

export const LANDING_NOTE = 'Landing zone — aliens land here';

/**
 * Actions that would succeed on tile (x,y) right now. Pure; validity comes from the core rules via
 * `apply`. Nothing is offered in the Landing zone (not even on structures grandfathered there).
 */
export function actionsForTile(state: GameState, x: number, y: number): Action[] {
  if (inLandingZone(state.map, x, y)) return [];
  const candidates: Action[] = [{ type: 'clear', x, y }];
  for (const crop of Object.keys(config.crops) as CropId[]) candidates.push({ type: 'plant', x, y, crop });
  candidates.push({ type: 'harvest', x, y });
  for (const structure of Object.keys(config.structures) as StructureType[]) {
    if (config.structures[structure].part) candidates.push({ type: 'build', x, y, structure });
  }
  candidates.push({ type: 'repair', x, y });
  candidates.push({ type: 'demolish', x, y });
  return candidates.filter((a) => apply(state, a).ok);
}

/** Why the structure on (x,y) cannot be demolished right now (e.g. a full silo), or null if it can or never can. */
export function demolishBlockedReason(state: GameState, x: number, y: number): string | null {
  const type = state.map.tiles[y * state.map.w + x]?.structure?.type;
  if (!type || !config.structures[type].part || inLandingZone(state.map, x, y)) return null;
  const r = apply(state, { type: 'demolish', x, y });
  return r.ok ? null : r.error;
}

/** Why a ready crop on (x,y) cannot be harvested right now (e.g. "Silo full"), or null. */
export function blockedReason(state: GameState, x: number, y: number): string | null {
  const t = state.map.tiles[y * state.map.w + x];
  if (!t?.crop?.ready) return null;
  const r = apply(state, { type: 'harvest', x, y });
  return r.ok ? null : r.error;
}

const BUY_SEEDS = 'Buy seeds to plant';
const BUILD_PARTS: GoodId[] = ['fencePart', 'turretKit', 'droneKit', 'siloKit'];

/**
 * Reasons why parts/seeds the player holds cannot be used on tile (x,y), de-duplicated, in
 * first-seen order. Pure; empty when nothing held is blocked here.
 */
export function unusableReasons(state: GameState, x: number, y: number): string[] {
  const t = state.map.tiles[y * state.map.w + x];
  if (!t) return [];
  if (inLandingZone(state.map, x, y)) return [LANDING_NOTE];
  const mods = techModifiers(state);
  const heldGoods: GoodId[] = [
    ...BUILD_PARTS,
    ...(Object.keys(config.crops) as CropId[]).map((c): GoodId => `seed:${c}`),
  ].filter((g) => (state.silo[g] ?? 0) > 0);
  const reasons: string[] = [];
  for (const good of heldGoods) {
    let why: string | null = null;
    if (t.kind === 'wild') why = `Clear this land first (${config.clearCost * mods.clearCostMult} cash)`;
    else if (t.kind !== 'cleared') why = actionsForTile(state, x, y).length === 0 ? 'Tile occupied' : null;
    else if (good === 'droneKit' && !mods.drones) why = 'Drone kit: research Drones first';
    else if (good === 'seed:voidmelon' && !mods.voidmelon) why = 'Research Exotic crops first';
    if (why && !reasons.includes(why)) reasons.push(why);
  }
  const holdsCrop = (Object.keys(config.crops) as CropId[]).some((c) => (state.silo[c] ?? 0) > 0);
  if (t.kind === 'cleared' && holdsCrop && !actionsForTile(state, x, y).some((a) => a.type === 'plant')) {
    reasons.push(BUY_SEEDS);
  }
  return reasons;
}

/** Tap on (x,y): selects it, or deselects when it is already the selected tile. */
export function nextSelection(
  selected: { x: number; y: number } | null,
  x: number,
  y: number,
): { x: number; y: number } | null {
  return selected && selected.x === x && selected.y === y ? null : { x, y };
}
