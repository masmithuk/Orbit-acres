import { battleStep } from '../core/battle';
import type { GameState } from '../core/state';

/**
 * One animation step of the battle. The step that finishes the battle also saves the state
 * (via `save`), so a reload shows the same result instead of re-rolling the wave. DOM-free.
 */
export function stepBattleFlow(state: GameState, save: (s: GameState) => void): { state: GameState; finished: boolean } {
  const wasDone = state.battle?.done ?? true;
  const next = battleStep(state);
  const finished = !wasDone && next.battle?.done === true;
  if (finished) save(next);
  return { state: next, finished };
}
