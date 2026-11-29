import { resolveBattle } from '../core/battle';
import { newGame } from '../core/newGame';
import { deserialize } from '../core/save';
import type { GameState } from '../core/state';

export const CORRUPT_NOTICE = "Save couldn't be loaded, starting fresh";
export const TAMPERED_NOTICE = 'Save data was modified or damaged — starting fresh';

export const noticeFor = (error: string): string => (error === 'tampered' ? TAMPERED_NOTICE : CORRUPT_NOTICE);

export interface Boot { state: GameState; notice?: string; resumedBattle: boolean }

export function pickSeed(seedParam?: number): number {
  return seedParam !== undefined && Number.isInteger(seedParam) && seedParam > 0
    ? seedParam
    : Math.floor(Math.random() * 2 ** 31) + 1;
}

/**
 * Decides the starting state from the raw save. A saved battle is resolved to completion
 * (the wave finished while the player was away). Corrupt or wrong-version saves start fresh.
 */
export function bootState(raw: string | null, seedParam?: number): Boot {
  if (raw === null) return { state: newGame(pickSeed(seedParam)), resumedBattle: false };
  const r = deserialize(raw);
  if ('error' in r) {
    return { state: newGame(pickSeed(seedParam)), notice: noticeFor(r.error), resumedBattle: false };
  }
  if (r.state.battle === null) return { state: r.state, resumedBattle: false };
  return { state: resolveBattle(r.state), resumedBattle: true };
}
