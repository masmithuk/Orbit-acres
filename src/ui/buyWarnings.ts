import { config } from '../core/config';
import { TECH_GATED_GOODS, techModifiers } from '../core/tech';
import { goodLabel } from './labels';
import type { CropId, GameState, GoodId } from '../core/state';

const isCrop = (g: GoodId): g is CropId => Object.hasOwn(config.crops, g);
/** The seed good for a crop. */
const seedOf = (crop: CropId): GoodId => `seed:${crop}`;

/** Crops are harvested produce: tradeable, but not plantable (that needs the seed). */
export const tradeOnly = (good: GoodId): boolean => isCrop(good);

/** True when the good's use is tech-gated and that research is still missing. */
export function needsResearch(state: GameState, good: GoodId): boolean {
  const gate = TECH_GATED_GOODS[good];
  return !!gate && !techModifiers(state)[gate.mod];
}

/** Warnings to show before buying `good`: why it may not be usable as expected. Pure; empty when none. */
export function buyWarnings(state: GameState, good: GoodId): string[] {
  const out: string[] = [];
  if (isCrop(good)) {
    out.push(`Harvested crop: can't be planted. Buy ${goodLabel(seedOf(good))} to plant — this is for trading.`);
    out.push(`Spoils about ${Math.round(config.crops[good].spoilPerDay * 100)}%/day in storage.`);
  }
  const gate = TECH_GATED_GOODS[good];
  if (gate && needsResearch(state, good)) out.push(`Needs ${gate.research} research to ${gate.verb}.`);
  return out;
}
