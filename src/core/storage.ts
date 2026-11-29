import { config } from './config';
import { techModifiers } from './tech';
import type { CropId, GameState, GoodId } from './state';

/** Player-facing error when the silo has no room; shared by buy, harvest and the batch summary. */
export const ERR_SILO_FULL = 'Silo full';

/** Units physically held in the silo (excludes in-transit orders). */
export function heldUnits(silo: GameState['silo']): number {
  return Object.values(silo).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

/** Total units held in the silo (crops, seeds and goods) plus units reserved by in-transit orders. */
export function siloUsed(state: GameState): number {
  return heldUnits(state.silo) + state.orders.reduce((sum, o) => sum + o.qty, 0);
}

/** Total storage capacity: silo (incl. tech bonus) if it stands, plus the farmhouse's houseCap while it stands. */
export function siloCapacity(state: GameState): number {
  const has = (type: string) => state.map.tiles.some((t) => t.structure?.type === type);
  const silo = has('silo') ? config.siloStorage.base + techModifiers(state).siloBonus : 0;
  return silo + (has('farmhouse') ? config.storage.houseCap : 0);
}

/**
 * Drops goods until at most `keep` units remain: crops first (config order), then every other
 * good in sorted GoodId key order. Returns the trimmed silo and the number of units removed.
 */
export function trimSilo(silo: GameState['silo'], keep: number): { silo: GameState['silo']; lost: number } {
  const out = { ...silo };
  let over = heldUnits(out) - keep;
  let lost = 0;
  const cropIds = Object.keys(config.crops) as GoodId[];
  const others = (Object.keys(out) as GoodId[]).filter((g) => !cropIds.includes(g)).sort();
  for (const good of [...cropIds, ...others]) {
    if (over <= 0) break;
    const have = out[good] ?? 0;
    const take = Math.min(have, over);
    if (take > 0) out[good] = have - take;
    over -= take;
    lost += take;
  }
  for (const good of Object.keys(out) as GoodId[]) if (!out[good]) delete out[good];
  return { silo: out, lost };
}

/**
 * One day of spoilage. Crop units only (seeds and parts never spoil):
 * each crop loses floor(qty * spoilPerDay) units, so small lots never vanish
 * (1 unit cannot spoil in a day). The epsilon guards against float error.
 */
export function spoil(state: GameState): GameState {
  const silo = { ...state.silo };
  for (const id of Object.keys(config.crops) as CropId[]) {
    const qty = silo[id];
    if (!qty) continue;
    silo[id] = qty - Math.floor(qty * config.crops[id].spoilPerDay + 1e-9);
  }
  return { ...state, silo };
}
