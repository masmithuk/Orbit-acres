import { config } from './config';
import type { GameState, GoodId, Tile } from './state';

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
  tiles[fh.y * w + fh.x] = { kind: 'structure', structure: { type: 'farmhouse', hp: 20 } };
  tiles[silo.y * w + silo.x] = { kind: 'structure', structure: { type: 'silo', hp: 10 } };
  return {
    version: 1,
    seed,
    rng: seed >>> 0,
    day: 1,
    cash: config.startCash,
    map: { w, h, tiles },
    silo: { ...config.startSeeds },
    // Task 3 fills prices.
    markets: { local: { prices: {} as Record<GoodId, number>, shocks: [] } },
    tech: [],
    // Task 6 replaces.
    nextWave: { day: config.firstWaveDay, aliens: [] },
    battle: null,
    status: 'playing',
    log: [],
  };
}
