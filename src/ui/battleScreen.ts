import { apply } from '../core/apply';
import { config } from '../core/config';
import { h } from './dom';
import type { GameState } from '../core/state';

export interface BattleBar {
  el: HTMLElement;
  update(state: GameState, fast: boolean): void;
}

/** Persistent control bar shown under the farm during a wave. Buttons are stable so taps are never lost to re-rendering. */
export function createBattleBar(opts: {
  onPanic(kind: 'flare' | 'neighbour'): void;
  onSpeed(): void;
}): BattleBar {
  const status = h('div', { class: 'battle-status', 'aria-live': 'polite' });
  const speed = h('button', { class: 'battle-btn', 'data-testid': 'battle-speed', onClick: opts.onSpeed }, '×1');
  const flare = h('button', { class: 'battle-btn', onClick: () => opts.onPanic('flare') });
  const neighbour = h('button', { class: 'battle-btn', onClick: () => opts.onPanic('neighbour') });
  const el = h('div', { class: 'battle-bar', role: 'region', 'aria-label': 'Battle', 'data-testid': 'battle-bar' },
    status, h('div', { class: 'battle-btns' }, flare, neighbour, speed));
  return {
    el,
    update(state, fast) {
      const b = state.battle;
      status.textContent = b
        ? `👾 Wave ${state.nextWave.index} · step ${b.step} · ${b.aliens.length} alien${b.aliens.length === 1 ? '' : 's'} left`
        : '';
      speed.textContent = fast ? '×2' : '×1';
      flare.textContent = `🚨 Flare (${config.battle.flare.cost})`;
      neighbour.textContent = `🧑‍🌾 Neighbour (${config.battle.neighbour.cost})`;
      flare.toggleAttribute('disabled', !apply(state, { type: 'panic', kind: 'flare' }).ok);
      neighbour.toggleAttribute('disabled', !apply(state, { type: 'panic', kind: 'neighbour' }).ok);
    },
  };
}
