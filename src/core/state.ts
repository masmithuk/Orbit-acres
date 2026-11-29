export type CropId = 'spudroot' | 'glowgrain' | 'starberry' | 'voidmelon';
export type GoodId = CropId | `seed:${CropId}` | 'fencePart' | 'turretKit' | 'droneKit' | 'repairKit';
export type StructureType = 'farmhouse' | 'silo' | 'fence' | 'turret' | 'drone';
export type AlienType = 'grunt' | 'flyer' | 'raider';
export type TechId = string; // ids defined in config.tech
export type MarketId = 'local';

export interface CropPlot {
  id: CropId;
  growth: number;
  ready: boolean;
  daysReady: number;
}
export interface Structure {
  type: StructureType;
  hp: number;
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

// Placeholder; filled in by Task 7.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface BattleState {}

export interface GameState {
  version: 1;
  seed: number;
  rng: number;
  day: number;
  cash: number;
  map: GameMap;
  silo: Partial<Record<GoodId, number>>;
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
  | { type: 'buy'; good: GoodId; qty: number }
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
  | { kind: 'cropRotted'; x: number; y: number }
  | { kind: 'gameOver'; reason: 'farmhouse' | 'bankrupt' };
