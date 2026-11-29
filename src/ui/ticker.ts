import { h } from './dom';
import type { GameState } from '../core/state';

/** Recent event lines (UI memory) shown under the map, plus the full Log tab. */
export interface Ticker {
  strip: HTMLElement;
  panel: HTMLElement;
  push(lines: string[]): void;
  render(state: GameState): void;
}

export function createTicker(): Ticker {
  const strip = h('div', { class: 'ticker', 'aria-live': 'polite' });
  const panel = h('div', { class: 'log' });
  let recent: string[] = [];
  return {
    strip,
    panel,
    push(lines) {
      recent = [...recent, ...lines].slice(-20);
    },
    render(state) {
      strip.replaceChildren(...recent.slice(-3).map((l) => h('div', null, l)));
      panel.replaceChildren(...[...state.log].reverse().map((l) => h('div', { class: 'log-line' }, l)));
    },
  };
}
