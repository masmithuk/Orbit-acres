import { applyAutoRepair } from './tech';
import { checkWave, planNextWave } from './waves';
import type { GameEvent, GameState } from './state';

/**
 * Closes a finished battle: auto-repair, plan the following wave, clear `battle`, then run the
 * wave check so a warning due on the same day is not skipped. Lost games are returned unchanged.
 */
export function finishBattle(state: GameState): { state: GameState; events: GameEvent[] } {
  if (!state.battle?.done || state.status === 'lost') return { state, events: [] };
  let s = applyAutoRepair(state);
  s = { ...s, nextWave: planNextWave(s), battle: null };
  return checkWave(s);
}
