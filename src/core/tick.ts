import { checkBankrupt } from './endgame';
import { startBattle } from './battle';
import { deliverOrders } from './deliveries';
import { growCrops } from './farm';
import { stepMarket } from './market';
import { spoil } from './storage';
import { checkWave } from './waves';
import type { GameEvent, GameState } from './state';

/** Every event interrupts fast-forward except a crop rotting. */
export const shouldStop = (events: GameEvent[]): boolean => events.some((e) => e.kind !== 'cropRotted');

/**
 * One day: day+1 -> spoil -> deliver orders (so today's deliveries don't spoil today) -> grow -> market -> wave check (arrival starts the battle)
 * -> bankrupt check (skipped when a battle just started). No-op during a battle or after game over.
 */
export function tick(state: GameState): { state: GameState; events: GameEvent[] } {
  if (state.battle !== null || state.status !== 'playing') return { state, events: [] };
  const events: GameEvent[] = [];
  let s: GameState = { ...state, day: state.day + 1 };
  s = spoil(s);
  const delivered = deliverOrders(s);
  s = delivered.state;
  events.push(...delivered.events);
  const grown = growCrops(s);
  s = grown.state;
  events.push(...grown.events);
  const market = stepMarket(s);
  s = market.state;
  events.push(...market.events);
  const wave = checkWave(s);
  s = wave.state;
  events.push(...wave.events);
  if (wave.events.some((e) => e.kind === 'waveArrived')) return { state: startBattle(s), events };
  const bankrupt = checkBankrupt(s);
  events.push(...bankrupt.events);
  return { state: bankrupt.state, events };
}
