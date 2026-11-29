import type { CropId } from './state';

export interface CropConfig {
  seedCost: number;
  growDays: number;
  yield: number;
  basePrice: number;
  spoilPerDay: number;
  attraction: number;
  requiresTech?: string;
}

/** Starting values, to be tuned in balancing. */
export const config = {
  map: { w: 16, h: 16 },
  /** Cleared start area, inclusive bounds. */
  startArea: { x0: 6, y0: 6, x1: 9, y1: 9 },
  farmhouse: { x: 7, y: 7 },
  silo: { x: 8, y: 7 },
  startCash: 500,
  startSeeds: { 'seed:spudroot': 4 } as const,
  clearCost: 20,
  rotAfterDays: 4,
  firstWaveDay: 6,
  crops: {
    spudroot: { seedCost: 5, growDays: 3, yield: 4, basePrice: 6, spoilPerDay: 0.02, attraction: 1 },
    glowgrain: { seedCost: 8, growDays: 4, yield: 5, basePrice: 9, spoilPerDay: 0.01, attraction: 1 },
    starberry: { seedCost: 15, growDays: 5, yield: 3, basePrice: 30, spoilPerDay: 0.05, attraction: 3 },
    voidmelon: {
      seedCost: 40,
      growDays: 8,
      yield: 2,
      basePrice: 120,
      spoilPerDay: 0.03,
      attraction: 6,
      requiresTech: 'exoticCrops',
    },
  } satisfies Record<CropId, CropConfig>,
};
