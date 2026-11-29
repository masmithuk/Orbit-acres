import { clearTile, harvest, plant } from './farm';
import { buy, sell } from './market';
import type { Action, GameState, Result } from './state';

/** Dispatches a player action. Never mutates `state`; failures return `{ ok:false }`. */
export function apply(state: GameState, action: Action): Result {
  switch (action.type) {
    case 'clear':
      return clearTile(state, action);
    case 'plant':
      return plant(state, action);
    case 'harvest':
      return harvest(state, action);
    case 'buy':
      return buy(state, action);
    case 'sell':
      return sell(state, action);
    default:
      return { ok: false, error: `Unsupported action: ${action.type}` };
  }
}
