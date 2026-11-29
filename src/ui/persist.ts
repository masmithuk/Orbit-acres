import { deserialize, serialize } from '../core/save';
import type { GameState } from '../core/state';

export const SAVE_KEY = 'orbit-acres:save';
export const LEADERBOARD_KEY = 'orbit-acres:leaderboard';

/** Saved game, or null when missing/corrupt/unavailable. */
export function loadGame(): GameState | null {
  try {
    const r = deserialize(localStorage.getItem(SAVE_KEY));
    return 'state' in r ? r.state : null;
  } catch {
    return null;
  }
}

export function saveGame(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {
    /* storage full or blocked: play on without autosave */
  }
}
