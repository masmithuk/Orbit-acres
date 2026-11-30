import type { AlienType, CropId, GoodId, StructureType, SupplierId } from './state';

export interface CropConfig {
  seedCost: number;
  growDays: number;
  yield: number;
  basePrice: number;
  spoilPerDay: number;
  attraction: number;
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
  },
} satisfies Record<CropId, CropConfig>;

export interface StructureConfig {
  hp: number;
  part?: GoodId;
  range?: number;
  dmg?: number;
  antiAir?: boolean;
  /** Ground towers only: damage multiplier against flyers, used when no walker is in range. */
  airMult?: number;
}

export interface AlienConfig {
  hp: number;
  /** Tiles moved per battle step. */
  speed: number;
  dmg: number;
  /** Flyers ignore fences and terrain. Drones hit them fully; turrets at `airMult`. */
  flies: boolean;
  /** Leaves the field after eating this many crops. */
  eatsThenLeaves?: number;
}

export type TechBranch = 'farming' | 'defence' | 'trade';
export interface TechConfig {
  cost: number;
  requires: string[];
  branch: TechBranch;
  name: string;
  desc: string;
}

type TechKey =
  | 'betterSeeds' | 'irrigation' | 'exoticCrops' | 'landSurvey' | 'reinforcedFence' | 'turretMk2'
  | 'drones' | 'autoRepair' | 'forecast' | 'biggerSilo' | 'lowFees' | 'ticketLicence';

const tech = {
  betterSeeds: { cost: 150, requires: [], branch: 'farming', name: 'Better Seeds', desc: '+1 yield per harvest.' },
  irrigation: { cost: 300, requires: ['betterSeeds'], branch: 'farming', name: 'Irrigation', desc: 'Crops grow 1 day faster (min 2).' },
  exoticCrops: { cost: 500, requires: ['irrigation'], branch: 'farming', name: 'Exotic Crops', desc: 'Unlocks voidmelon.' },
  landSurvey: { cost: 250, requires: [], branch: 'farming', name: 'Land Survey', desc: 'Clearing costs 50% less.' },
  reinforcedFence: { cost: 200, requires: [], branch: 'defence', name: 'Reinforced Fence', desc: 'Fences have double hp.' },
  turretMk2: { cost: 400, requires: ['reinforcedFence'], branch: 'defence', name: 'Turret Mk2', desc: 'Turret damage +50%.' },
  drones: { cost: 150, requires: [], branch: 'defence', name: 'Drones', desc: 'Unlocks building drones.' },
  autoRepair: { cost: 500, requires: ['turretMk2'], branch: 'defence', name: 'Auto Repair', desc: 'Structures heal 25% of max hp after a wave.' },
  forecast: { cost: 200, requires: [], branch: 'trade', name: 'Forecast', desc: 'Shows the next-day price trend.' },
  biggerSilo: { cost: 250, requires: [], branch: 'trade', name: 'Bigger Silo', desc: '+100 silo capacity.' },
  lowFees: { cost: 350, requires: ['forecast'], branch: 'trade', name: 'Low Fees', desc: 'Market spread reduced by a third.' },
  ticketLicence: { cost: 1000, requires: ['lowFees'], branch: 'trade', name: 'Ticket Licence', desc: 'Allows buying a ticket home.' },
} satisfies Record<string, TechConfig> as Record<string, TechConfig> & Record<TechKey, TechConfig>;

export const config = {
  tech,
  /** Display glyphs/names shared by the UI and the pure batch summaries. */
  display: {
    cropEmoji: { spudroot: '🥔', glowgrain: '🌾', starberry: '🍓', voidmelon: '🍈' } as Record<CropId, string>,
    structureEmoji: { farmhouse: '🏠', silo: '🛢️', fence: '🧱', turret: '🔫', drone: '🛸' } as Record<StructureType, string>,
    /** One short light-hearted line per good ("simple folks in space" tone); searchable in the Market. */
    goodFlavour: {
      spudroot: 'Hardy tuber. Grows anywhere, tastes of nothing.',
      glowgrain: 'Glows faintly. Makes a decent porridge.',
      starberry: 'Sweet, sticky, and very popular on the station.',
      voidmelon: 'Big, strange and pricey. Hums when ripe.',
      'seed:spudroot': 'A handful of plain old tuber starts. Dirt not included.',
      'seed:glowgrain': 'Tiny seeds that glow in the sack.',
      'seed:starberry': 'Fussy little seeds with big ideas.',
      'seed:voidmelon': 'Handle with care. They stare back.',
      fencePart: 'A sturdy panel of fence. Walkers hate stairs.',
      turretKit: 'Bolt-together auto-turret. Aliens hate it.',
      droneKit: 'Little buzzy gun-bot. Flyers hate it.',
      repairKit: 'Tape, bolts and good intentions.',
      siloKit: 'Flat-pack grain silo. Some assembly, much swearing.',
    } as Record<GoodId, string>,
    /** Crop alien attraction shown as Low (< med), Med (< high) or High. */
    attractionLevels: { med: 3, high: 6 },
    partName: { fencePart: '🧱 fence part', turretKit: '🔫 turret kit', droneKit: '🛸 drone kit', repairKit: '🔧 repair kit', siloKit: '🛢️ silo kit' } as Partial<Record<GoodId, string>>,
  },
  /** Tech effect magnitudes (read via techModifiers). */
  techEffects: {
    yieldBonus: 1,
    growDaysDelta: -1,
    minGrowDays: 2,
    clearCostMult: 0.5,
    fenceHpMult: 2,
    turretDmgMult: 1.5,
    spreadMult: 2 / 3,
    autoRepairFrac: 0.25,
    /** |price change| below this fraction is reported as flat. */
    forecastFlatFrac: 0.01,
  },
  ticketPrice: 5000,
  score: { base: 10000, perDay: 50 },
  leaderboardSize: 10,
  /** Save-envelope settings: tamper deterrent only (client-side, so never real security). */
  envelope: { tag: 'OA1', salt: 'q7Zr~oa!4f1c9e-vw2' },
  /** Mini-game quality anchors: quality 0 -> `min`, `mid` -> 0, 1 -> `max` (linear each side). */
  miniGame: { mid: 0.5, min: -0.1, max: 0.2 },
  /** `landingRing`: width of the outer Landing zone (aliens land there; nothing can be built). */
  map: { w: 16, h: 16, landingRing: 1 },
  /** Cleared start area, inclusive bounds. */
  startArea: { x0: 6, y0: 6, x1: 9, y1: 9 },
  farmhouse: { x: 7, y: 7 },
  silo: { x: 8, y: 7 },
  /** Farmhouse storage: always available while the farmhouse stands, even with no silo. */
  storage: { houseCap: 10 },
  /** Storage per standing silo: base capacity plus the `biggerSilo` bonus (each silo gets it). */
  siloStorage: { base: 100, biggerSiloBonus: 100 },
  /** Max days a fast-forward runs before stopping. */
  ffMaxDays: 30,
  startCash: 500,
  startSeeds: { 'seed:spudroot': 4 } as const,
  /** Extra starting goods so the first wave can be met with one turret. */
  startGoods: { turretKit: 1 } as const,
  /** Repair: hp restored per repair kit during Plan. */
  repair: { hpPerKit: 25 },
  guidance: {
    landing: (day: number) => `Aliens land on day ${day}. Buy a turret kit, then tap a cleared ▫️ tile → Build turret.`,
    wave1: 'Build turrets; drones stop flyers.',
    flyerWave: 'Flyers ignore fences — research Drones.',
    flyerSoon: 'Flyers start next wave — research Drones (turrets only do half damage to them).',
    lowFunds: 'Low funds: sell goods or plant now — you lose if broke at day end.',
  },
  clearCost: 20,
  rotAfterDays: 4,
  waves: {
    firstDay: 6,
    startInterval: 6,
    minInterval: 3,
    /** Interval shrinks by 1 every this many waves. */
    shrinkEvery: 3,
    warnDays: 3,
    baseCount: 3,
    perWave: 1,
    attractionPerExtra: 10,
    flyerFromWave: 3,
    flyerDivisor: 4,
    raiderFromWave: 4,
    raiderDivisor: 5,
  },
  crops: cropsConfig,
  structures: {
    farmhouse: { hp: 100 },
    silo: { hp: 60, part: 'siloKit' },
    fence: { hp: 30, part: 'fencePart' },
    turret: { hp: 40, part: 'turretKit', range: 3, dmg: 6, airMult: 0.5 },
    drone: { hp: 20, part: 'droneKit', range: 4, dmg: 4, antiAir: true },
  } satisfies Record<StructureType, StructureConfig> as Record<StructureType, StructureConfig>,
  /**
   * Per-tower upgrades. Index 0 is level 2, index 1 level 3. `cost` is cash; dmg/range/hp are
   * added to the level-1 stats in `structures` (turret dmg is then scaled by Turret Mk2).
   */
  towerLevels: {
    turret: [
      { cost: 80, dmg: 3, range: 0, hp: 15 },
      { cost: 180, dmg: 4, range: 1, hp: 15 },
    ],
    drone: [
      { cost: 100, dmg: 2, range: 0, hp: 10 },
      { cost: 220, dmg: 3, range: 1, hp: 10 },
    ],
  } as Partial<Record<StructureType, { cost: number; dmg: number; range: number; hp: number }[]>>,
  aliens: {
    grunt: { hp: 12, speed: 1, dmg: 4, flies: false },
    flyer: { hp: 8, speed: 1, dmg: 3, flies: true, eatsThenLeaves: 2 },
    raider: { hp: 15, speed: 1, dmg: 6, flies: false },
  } satisfies Record<AlienType, AlienConfig> as Record<AlienType, AlienConfig>,
  battle: {
    maxSteps: 120,
    /** UI animation: ms per battle step at x1; the speed buttons divide it. */
    stepMs: 400,
    speeds: [1, 2, 4],
    /** UI battle overlay: animation lengths (ms) and the most alien sprites drawn at once. */
    anim: { spawnMs: 250, popMs: 250, fleeMs: 600, tracerMs: 150, flashMs: 150, maxSprites: 60 },
    /** Farmer melee: dmg per step to one alien within `reach` (Manhattan). */
    farmer: { dmg: 2, reach: 1 },
    /** The `count` aliens nearest the farmhouse retreat. */
    flare: { cost: 30, count: 3 },
    /** Temporary turret (config.structures.turret stats) at the farmhouse for `steps` steps. */
    neighbour: { cost: 60, steps: 20 },
  },
  /** Delivery suppliers: arrival delay in days and price multiplier on the local buy price. */
  suppliers: [
    { id: 'kepler', name: 'Kepler Depot', days: 1, priceMult: 1.2 },
    { id: 'orbital', name: 'Orbital Exchange', days: 3, priceMult: 1 },
    { id: 'core', name: 'Core Worlds', days: 6, priceMult: 0.8 },
  ] as { id: SupplierId; name: string; days: number; priceMult: number }[],
  /** Fraction of the part's base price refunded in cash on demolish. */
  demolishRefund: 0.5,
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
      siloKit: 150,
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
