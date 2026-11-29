import { config } from './config';
import { shouldStop, tick } from './tick';
import type { GameEvent, GameState } from './state';

/** Ticks until an interrupting event, a battle, game over, or `maxDays`. Never runs during a battle. */
export function fastForward(
  state: GameState,
  maxDays: number = config.ffMaxDays,
): { state: GameState; events: GameEvent[]; days: number } {
  const events: GameEvent[] = [];
  let s = state;
  let days = 0;
  while (days < maxDays && s.battle === null && s.status === 'playing') {
    const r = tick(s);
    s = r.state;
    events.push(...r.events);
    days++;
    if (shouldStop(r.events)) break;
  }
  return { state: s, events, days };
}
