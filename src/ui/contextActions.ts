import { apply } from '../core/apply';
import { config } from '../core/config';
import type { Action, CropId, GameState, StructureType } from '../core/state';

/** Actions that would succeed on tile (x,y) right now. Pure; validity comes from the core rules via `apply`. */
export function actionsForTile(state: GameState, x: number, y: number): Action[] {
  const candidates: Action[] = [{ type: 'clear', x, y }];
  for (const crop of Object.keys(config.crops) as CropId[]) candidates.push({ type: 'plant', x, y, crop });
  candidates.push({ type: 'harvest', x, y });
  for (const structure of Object.keys(config.structures) as StructureType[]) {
    if (config.structures[structure].part) candidates.push({ type: 'build', x, y, structure });
  }
  candidates.push({ type: 'build', x, y, structure: 'silo' });
  candidates.push({ type: 'repair', x, y });
  candidates.push({ type: 'demolish', x, y });
  return candidates.filter((a) => apply(state, a).ok);
}

/** Why a ready crop on (x,y) cannot be harvested right now (e.g. "Silo full"), or null. */
export function blockedReason(state: GameState, x: number, y: number): string | null {
  const t = state.map.tiles[y * state.map.w + x];
  if (!t?.crop?.ready) return null;
  const r = apply(state, { type: 'harvest', x, y });
  return r.ok ? null : r.error;
}
