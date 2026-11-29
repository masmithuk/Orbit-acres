import { config } from './config';
import { addLog } from './farm';
import { buyPrice, sellPrice } from './market';
import { techModifiers } from './tech';
import type { CropId, GameEvent, GameState, GoodId } from './state';

/** Cheapest seed the player can currently plant, at market buy price. */
export function cheapestSeed(state: GameState): number {
  const m = techModifiers(state);
  const crops = (Object.keys(config.crops) as CropId[]).filter((c) => c !== 'voidmelon' || m.voidmelon);
  return Math.min(...crops.map((c) => buyPrice(state, `seed:${c}`)));
}

/** True when cash can't buy a seed and nothing is planted: the player is close to bankruptcy. */
export function lowFunds(state: GameState): boolean {
  return state.cash < cheapestSeed(state) && !state.map.tiles.some((t) => t.crop) && state.orders.length === 0;
}

/**
 * End-of-day bankruptcy check: cash can't buy a seed, nothing is growing, and the silo
 * couldn't be sold for a seed either. Pure; the day tick calls it.
 */
export function checkBankrupt(state: GameState): { state: GameState; events: GameEvent[] } {
  if (state.status !== 'playing') return { state, events: [] };
  const seed = cheapestSeed(state);
  if (state.cash >= seed) return { state, events: [] };
  if (state.map.tiles.some((t) => t.crop)) return { state, events: [] };
  if (state.orders.length > 0) return { state, events: [] }; // paid goods are on their way
  let siloValue = 0;
  for (const [good, qty] of Object.entries(state.silo) as [GoodId, number][]) {
    siloValue += sellPrice(state, good) * (qty ?? 0);
  }
  if (siloValue >= seed) return { state, events: [] };
  const lost: GameState = { ...state, status: 'lost', lostReason: 'bankrupt' };
  return {
    state: addLog(lost, 'You are bankrupt. The farm is lost.'),
    events: [{ kind: 'gameOver', reason: 'bankrupt' }],
  };
}

/** Won: day bonus + cash. Anything else scores 0 (the leaderboard still records day and won:false). */
export function score(state: GameState): number {
  if (state.status !== 'won') return 0;
  return Math.max(0, config.score.base - state.day * config.score.perDay) + Math.floor(state.cash);
}
