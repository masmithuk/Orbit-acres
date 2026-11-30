export type CropId = 'spudroot' | 'glowgrain' | 'starberry' | 'voidmelon';
export type GoodId = CropId | `seed:${CropId}` | 'fencePart' | 'turretKit' | 'droneKit' | 'repairKit' | 'siloKit';
export type StructureType = 'farmhouse' | 'silo' | 'fence' | 'turret' | 'drone';
export type AlienType = 'grunt' | 'flyer' | 'raider';
export type TechId = string; // ids defined in config.tech
export type MarketId = 'local';
export type SupplierId = 'kepler' | 'orbital' | 'core';

export interface Order {
  id: number;
  good: GoodId;
  qty: number;
  supplier: SupplierId;
  arrivesDay: number;
  paid: number;
}

export interface CropPlot {
  id: CropId;
  growth: number;
  ready: boolean;
  daysReady: number;
}
export interface Structure {
  type: StructureType;
  hp: number;
  /** Tower upgrade level (turret/drone), 1-based; missing = 1. */
  level?: number;
}
export interface Tile {
  kind: 'wild' | 'cleared' | 'plot' | 'structure';
  crop?: CropPlot;
  structure?: Structure;
}
export interface GameMap {
  w: number;
  h: number;
  tiles: Tile[]; // index = y*w + x
}

export interface MarketState {
  prices: Record<GoodId, number>;
  shocks: { good: GoodId; mult: number; daysLeft: number }[];
}
export interface WaveSpec {
  /** 1-based wave number. */
  index: number;
  day: number;
  aliens: { type: AlienType; count: number }[];
}

export interface Alien {
  id: number;
  type: AlienType;
  x: number;
  y: number;
  hp: number;
  /** Tiles still to walk, ending at the target. Empty when standing on the target (or idle). */
  path: [number, number][];
  /** Crops eaten this battle (flyers leave after config.aliens[type].eatsThenLeaves). */
  ate?: number;
}
/** One battle loss, with the alien type that caused it; used to build `losses.cause`. */
export interface BattleLossEvent {
  kind: 'crop' | StructureType;
  by: AlienType;
  goodsLost?: number;
  /** Units still held after a silo loss (trimmed to the remaining capacity). */
  goodsKept?: number;
}
/** One hit in a battle step, for the view's attack animations. Positions are [x, y] tiles. */
export interface Shot {
  from: [number, number];
  to: [number, number];
  kind: 'turret' | 'drone' | 'neighbour' | 'farmer';
  targetId: number;
  /** The hit dropped the target to 0 hp. */
  killed: boolean;
}
export interface BattleState {
  step: number;
  aliens: Alien[];
  used: { flare: boolean; neighbour: boolean };
  losses: { cropsEaten: number; structuresLost: StructureType[]; goodsLost: number; cause: string[] };
  done: boolean;
  farmer: { x: number; y: number };
  neighbourStepsLeft: number;
  /** Bookkeeping for `losses.cause`: aliens spawned per type and each loss with its culprit. */
  tally: { spawned: Partial<Record<AlienType, number>>; events: BattleLossEvent[] };
  /** Hits made in the most recent step (replaced every step). */
  shots: Shot[];
  /** Ids of aliens sent away by the latest Flare (not killed); cleared on the next step. */
  fled: number[];
}

export interface GameState {
  version: 2;
  seed: number;
  rng: number;
  day: number;
  cash: number;
  map: GameMap;
  silo: Partial<Record<GoodId, number>>;
  /** Bought goods still in transit; their qty counts against storage. */
  orders: Order[];
  nextOrderId: number;
  markets: Record<MarketId, MarketState>;
  tech: TechId[];
  nextWave: WaveSpec;
  battle: BattleState | null;
  status: 'playing' | 'won' | 'lost';
  lostReason?: 'farmhouse' | 'bankrupt';
  log: string[]; // last 20 player-facing messages
}

export type Action =
  | { type: 'clear'; x: number; y: number }
  | { type: 'plant'; x: number; y: number; crop: CropId }
  | { type: 'harvest'; x: number; y: number }
  | { type: 'build'; x: number; y: number; structure: StructureType }
  | { type: 'demolish'; x: number; y: number }
  | { type: 'repair'; x: number; y: number }
  | { type: 'upgrade'; x: number; y: number }
  | { type: 'buy'; good: GoodId; qty: number; supplier: SupplierId }
  | { type: 'sell'; good: GoodId; qty: number }
  | { type: 'research'; tech: TechId }
  | { type: 'buyTicket' }
  | { type: 'panic'; kind: 'flare' | 'neighbour' };

export type Result = { ok: true; state: GameState } | { ok: false; error: string };
export type GameEvent =
  | { kind: 'harvestReady'; x: number; y: number }
  | { kind: 'marketShock'; good: GoodId; mult: number; text: string }
  | { kind: 'waveWarning'; wave: WaveSpec }
  | { kind: 'waveArrived' }
  | { kind: 'delivery'; good: GoodId; qty: number; supplier: SupplierId }
  | { kind: 'cropRotted'; x: number; y: number }
  | { kind: 'gameOver'; reason: 'farmhouse' | 'bankrupt' };
