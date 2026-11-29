import { config } from '../core/config';
import { lowFunds } from '../core/endgame';
import { siloCapacity, siloUsed } from '../core/storage';
import { h } from './dom';
import { describeWave } from './labels';
import type { GameState } from '../core/state';

export function renderHud(el: HTMLElement, s: GameState, onStorage?: () => void): void {
  const daysLeft = s.nextWave.day - s.day;
  const warned = daysLeft <= config.waves.warnDays;
  el.replaceChildren(
    h('div', { class: 'hud-row' },
      h('span', { 'data-testid': 'hud-day' }, `Day ${s.day}`),
      h('span', { class: 'cash', 'data-testid': 'hud-cash' }, `💰 ${s.cash.toFixed(0)}`),
      h('button', { class: 'hud-storage', 'data-testid': 'hud-storage', 'aria-label': 'Show storage contents', onClick: onStorage }, `🏠🛢️ ${siloUsed(s)}/${siloCapacity(s)}`),
      ...(s.orders.length ? [h('span', { 'data-testid': 'hud-transit' }, `📦 ${s.orders.length} arriving`)] : []),
    ),
    h('div', { class: `hud-row wave${warned ? ' warn' : ''}` },
      h('span', null, `Next wave in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (wave ${s.nextWave.index})`),
    ),
    ...(lowFunds(s) ? [h('div', { class: 'hud-low', role: 'alert', 'data-testid': 'hud-low' }, config.guidance.lowFunds)] : []),
    ...(warned ? [h('div', { class: 'hud-preview' }, describeWave(s.nextWave, daysLeft))] : []),
  );
}
