import { clearTile, harvest, plant } from './farm';
import { build, demolish, repair, upgrade } from './structures';
import { buy, sell } from './market';
import { panic } from './battle';
import { buyTicket, research } from './tech';
import type { Action, GameState, Result } from './state';

/** Dispatches a player action. Never mutates `state`; failures return `{ ok:false }`. */
export function apply(state: GameState, action: Action): Result {
  if (state.status !== 'playing') return { ok: false, error: 'Game over' };
  switch (action.type) {
    case 'clear':
      return clearTile(state, action);
    case 'plant':
      return plant(state, action);
    case 'harvest':
      return harvest(state, action);
    case 'build':
      return build(state, action);
    case 'demolish':
      return demolish(state, action);
    case 'repair':
      return repair(state, action);
    case 'upgrade':
      return upgrade(state, action);
    case 'buy':
      return buy(state, action);
    case 'sell':
      return sell(state, action);
    case 'research':
      return research(state, action);
    case 'buyTicket':
      return buyTicket(state);
    case 'panic':
      return panic(state, action);
    default: {
      const unknown: never = action;
      return { ok: false, error: `Unsupported action: ${(unknown as { type: string }).type}` };
    }
  }
}
