import type { GameState } from '../core/state';

/** Remembers the previous day's local prices in UI memory, whichever tab is showing. */
export interface PriceTracker {
  observe(state: GameState): void;
  prev(): Record<string, number>;
  reset(): void;
}

export function createPriceTracker(): PriceTracker {
  let lastDay: number | null = null;
  let last: Record<string, number> = {};
  let prev: Record<string, number> = {};
  return {
    observe(state) {
      if (state.day === lastDay) return;
      if (lastDay !== null) prev = last;
      lastDay = state.day;
      last = { ...state.markets.local.prices };
    },
    prev: () => prev,
    reset() {
      lastDay = null;
      last = {};
      prev = {};
    },
  };
}
