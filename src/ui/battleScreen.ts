import { apply } from '../core/apply';
import { config } from '../core/config';
import { h } from './dom';
import type { GameState } from '../core/state';

export interface BattleBar {
  el: HTMLElement;
  update(state: GameState, speed: number, paused: boolean): void;
}

/** Persistent control bar shown under the farm during a wave. Buttons are stable so taps are never lost to re-rendering. */
export function createBattleBar(opts: {
  onPanic(kind: 'flare' | 'neighbour'): void;
  onSpeed(speed: number): void;
  onPause(): void;
}): BattleBar {
  const status = h('div', { class: 'battle-status', 'aria-live': 'polite' });
  const pause = h('button', { class: 'battle-btn play-btn', 'data-testid': 'battle-pause', onClick: opts.onPause });
  const speeds = config.battle.speeds.map((x) =>
    h('button', { class: 'battle-btn play-btn', 'data-testid': `battle-speed-${x}`, onClick: () => opts.onSpeed(x) }, `${'▶'.repeat(Math.min(x, 3))} ×${x}`));
  const flare = h('button', { class: 'battle-btn', onClick: () => opts.onPanic('flare') });
  const neighbour = h('button', { class: 'battle-btn', onClick: () => opts.onPanic('neighbour') });
  const el = h('div', { class: 'battle-bar', role: 'region', 'aria-label': 'Battle', 'data-testid': 'battle-bar' },
    status,
    h('div', { class: 'battle-btns play-row', role: 'group', 'aria-label': 'Battle speed' }, pause, ...speeds),
    h('div', { class: 'battle-btns' }, flare, neighbour));
  return {
    el,
    update(state, speed, paused) {
      const b = state.battle;
      const left = (type: string) => b?.aliens.filter((a) => a.type === type).length ?? 0;
      const mix = b ? (['grunt', 'flyer', 'raider'] as const).filter((t) => left(t) > 0).map((t) => `${left(t)} ${t}`).join(', ') : '';
      status.textContent = b
        ? `👾 Wave ${state.nextWave.index} · step ${b.step} · ${b.aliens.length} left${mix ? ` (${mix})` : ''}${paused ? ' · ⏸ paused' : ''}`
        : '';
      pause.textContent = paused ? '▶ Play' : '⏸ Pause';
      pause.setAttribute('aria-pressed', String(paused));
      speeds.forEach((btn, i) => {
        const on = !paused && config.battle.speeds[i] === speed;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      flare.textContent = `🚨 Flare (${config.battle.flare.cost})`;
      neighbour.textContent = `🧑‍🌾 Neighbour (${config.battle.neighbour.cost})`;
      flare.toggleAttribute('disabled', !apply(state, { type: 'panic', kind: 'flare' }).ok);
      neighbour.toggleAttribute('disabled', !apply(state, { type: 'panic', kind: 'neighbour' }).ok);
    },
  };
}
