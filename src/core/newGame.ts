import { config } from './config';
import type { GameState, Tile } from './state';
import { waveAliens } from './waves';

export function newGame(seed: number): GameState {
  const { w, h } = config.map;
  const a = config.startArea;
  const tiles: Tile[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inArea = x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1;
      tiles.push(inArea ? { kind: 'cleared' } : { kind: 'wild' });
    }
  }
  const fh = config.farmhouse;
  const silo = config.silo;
  tiles[fh.y * w + fh.x] = { kind: 'structure', structure: { type: 'farmhouse', hp: config.structures.farmhouse.hp } };
  tiles[silo.y * w + silo.x] = { kind: 'structure', structure: { type: 'silo', hp: config.structures.silo.hp } };
  const state: GameState = {
    version: 2,
    seed,
    rng: seed >>> 0,
    day: 1,
    cash: config.startCash,
    map: { w, h, tiles },
    silo: { ...config.startSeeds, ...config.startGoods },
    orders: [],
    nextOrderId: 1,
    markets: { local: { prices: { ...config.market.basePrices }, shocks: [] } },
    tech: [],
    nextWave: { index: 1, day: config.waves.firstDay, aliens: [] },
    battle: null,
    status: 'playing',
    log: [config.guidance.landing(config.waves.firstDay)],
  };
  return { ...state, nextWave: { ...state.nextWave, aliens: waveAliens(state, 1) } };
}
