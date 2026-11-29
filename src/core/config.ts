import type { CropId, GoodId } from './state';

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
const cropBase = (id: CropId) => cropsConfig[id].basePrice;
const cropSeed = (id: CropId) => cropsConfig[id].seedCost;

const cropsConfig = {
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
} satisfies Record<CropId, CropConfig>;

export const config = {
  map: { w: 16, h: 16 },
  /** Cleared start area, inclusive bounds. */
  startArea: { x0: 6, y0: 6, x1: 9, y1: 9 },
  farmhouse: { x: 7, y: 7 },
  silo: { x: 8, y: 7 },
  /** Silo storage: base capacity and bonus per `biggerSilo` tech (Task 8 routes via techModifiers). */
  siloStorage: { base: 100, biggerSiloBonus: 100 },
  startCash: 500,
  startSeeds: { 'seed:spudroot': 4 } as const,
  clearCost: 20,
  rotAfterDays: 4,
  firstWaveDay: 6,
  crops: cropsConfig,
  market: {
    spread: 0.15,
    meanRevert: 0.1,
    volatility: 0.08,
    shockChancePerDay: 0.1,
    /** Floor for the underlying price, as a fraction of base. */
    minPriceFrac: 0.2,
    /** Ceiling for the final (shock-adjusted) price, as a multiple of base. */
    maxPriceFrac: 3,
    basePrices: {
      spudroot: cropBase('spudroot'),
      glowgrain: cropBase('glowgrain'),
      starberry: cropBase('starberry'),
      voidmelon: cropBase('voidmelon'),
      'seed:spudroot': cropSeed('spudroot'),
      'seed:glowgrain': cropSeed('glowgrain'),
      'seed:starberry': cropSeed('starberry'),
      'seed:voidmelon': cropSeed('voidmelon'),
      fencePart: 10,
      turretKit: 60,
      droneKit: 80,
      repairKit: 15,
    } satisfies Record<GoodId, number> as Record<GoodId, number>,
    shocks: [
      { good: 'starberry', mult: 1.8, days: 4, text: 'Starberry craze: prices soar!' },
      { good: 'spudroot', mult: 0.6, days: 3, text: 'Spudroot glut: prices slump.' },
      { good: 'glowgrain', mult: 1.5, days: 3, text: 'Glowgrain shortage on the station.' },
      { good: 'voidmelon', mult: 0.6, days: 4, text: 'Voidmelon oversupply: prices drop.' },
      { good: 'turretKit', mult: 1.6, days: 3, text: 'Turret kits in demand after raids.' },
      { good: 'fencePart', mult: 0.7, days: 3, text: 'Fence part clearance sale.' },
    ] as { good: GoodId; mult: number; days: number; text: string }[],
  },
};
