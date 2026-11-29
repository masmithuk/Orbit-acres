import { deserialize, serialize, type Leaderboard } from '../core/save';
import type { GameState } from '../core/state';

export const SAVE_KEY = 'orbit-acres:save';
export const LEADERBOARD_KEY = 'orbit-acres:leaderboard';

/** Raw save string, or null when missing or storage is unavailable. */
export function readSaveRaw(): string | null {
  try {
    return localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}

/** Saved game, or null when missing/corrupt/unavailable. */
export function loadGame(): GameState | null {
  const r = deserialize(readSaveRaw());
  return 'state' in r ? r.state : null;
}

export function saveGame(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {
    /* storage full or blocked: play on without autosave */
  }
}

export function clearGame(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

export function loadLeaderboard(): Leaderboard {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(LEADERBOARD_KEY) ?? 'null');
    const entries = (data as Leaderboard | null)?.entries;
    if (Array.isArray(entries)) {
      return { entries: entries.filter((e) => typeof e?.score === 'number' && typeof e?.day === 'number') };
    }
  } catch {
    /* fall through */
  }
  return { entries: [] };
}

export function saveLeaderboard(lb: Leaderboard): void {
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(lb));
  } catch {
    /* ignore */
  }
}
