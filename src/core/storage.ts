import { config } from './config';
import { techModifiers } from './tech';
import type { CropId, GameState } from './state';

/** Total units held in the silo (crops, seeds and goods). */
export function siloUsed(state: GameState): number {
  return Object.values(state.silo).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

/** Silo capacity including tech bonus. */
export function siloCapacity(state: GameState): number {
  if (!state.map.tiles.some((t) => t.structure?.type === 'silo')) return 0;
  return config.siloStorage.base + techModifiers(state).siloBonus;
}

/**
 * One day of spoilage. Crop units only (seeds and parts never spoil):
 * each crop's qty becomes floor(qty * (1 - spoilPerDay)). The epsilon guards
 * against float error such as 60 * 0.95 = 56.999999...
 */
export function spoil(state: GameState): GameState {
  const silo = { ...state.silo };
  for (const id of Object.keys(config.crops) as CropId[]) {
    const qty = silo[id];
    if (!qty) continue;
    silo[id] = Math.floor(qty * (1 - config.crops[id].spoilPerDay) + 1e-9);
  }
  return { ...state, silo };
}
