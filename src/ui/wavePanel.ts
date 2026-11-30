import { h } from './dom';
import { ALIEN_EMOJI, STRUCTURE_EMOJI } from './labels';
import { waveIntel } from './waveIntel';
import type { Action, GameState } from '../core/state';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface WavePanel {
  el: HTMLElement;
  render(state: GameState, dispatch: (a: Action) => void): void;
}

/** Wave tab: incoming aliens with their stats, then every tower with its damage and an Upgrade button. */
export function createWavePanel(): WavePanel {
  const el = h('div', { class: 'wave-panel', 'data-testid': 'wave-panel' });
  return {
    el,
    render(state, dispatch) {
      const w = waveIntel(state);
      const when = w.inBattle ? 'under attack now' : `in ${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'}`;
      const alienRows = w.aliens.map((a) =>
        h('tr', { 'data-testid': `wave-alien-${a.type}` },
          h('td', null, `${ALIEN_EMOJI[a.type]} ${cap(a.type)}`),
          h('td', { class: 'num' }, w.inBattle ? `${w.remaining[a.type] ?? 0}/${a.count}` : String(a.count)),
          h('td', { class: 'num' }, String(a.hp)),
          h('td', { class: 'num' }, String(a.dmg)),
          h('td', { class: 'num' }, String(a.speed)),
        ));
      const notes = w.aliens.map((a) => h('li', null, `${ALIEN_EMOJI[a.type]} ${a.note}`));
      const towerRows = w.towers.map((t) => {
        const up = t.nextCost !== null && t.next
          ? h('button', {
              class: 'tower-up',
              'data-testid': `upgrade-${t.x}-${t.y}`,
              disabled: w.inBattle || state.cash < t.nextCost,
              title: `Lv${t.level + 1}: dmg ${t.next.dmg}, range ${t.next.range}, hp ${t.next.maxHp}`,
              onClick: () => dispatch({ type: 'upgrade', x: t.x, y: t.y }),
            }, `⬆ ${t.nextCost}`)
          : h('span', { class: 'muted' }, 'Max');
        return h('tr', { 'data-testid': `tower-${t.x}-${t.y}` },
          h('td', null, `${STRUCTURE_EMOJI[t.type]} (${t.x},${t.y})`),
          h('td', { class: 'num' }, `${t.level}/${t.maxLevel}`),
          h('td', { class: 'num' }, `${t.dmg}${t.next ? `→${t.next.dmg}` : ''}`),
          h('td', { class: 'num' }, `${t.range}${t.next && t.next.range > t.range ? `→${t.next.range}` : ''}`),
          h('td', { class: 'num' }, `${t.hp}/${t.maxHp}`),
          h('td', null, up),
        );
      });
      el.replaceChildren(
        h('h3', null, `👾 Wave ${w.index} — ${when}`),
        ...(w.forecast ? [h('p', { class: 'muted' }, 'Forecast: more crops attract more aliens. Locked in 3 days before landing.')] : []),
        h('table', { class: 'intel' },
          h('thead', null, h('tr', null, h('th', null, 'Alien'), h('th', { class: 'num' }, w.inBattle ? 'Left' : 'Count'), h('th', { class: 'num' }, 'HP'), h('th', { class: 'num' }, 'Dmg'), h('th', { class: 'num' }, 'Spd'))),
          h('tbody', null, ...alienRows)),
        h('ul', { class: 'intel-notes' }, ...notes),
        h('p', { class: 'intel-sum', 'data-testid': 'wave-totals' },
          `Walker HP ${w.groundHp} vs turret dmg ${w.groundDps}/step · Flyer HP ${w.airHp} vs drone dmg ${w.airDps}/step`),
        ...w.warnings.map((x) => h('p', { class: 'warn-line' }, `⚠ ${x}`)),
        h('h3', null, '🛡️ Towers'),
        w.towers.length
          ? h('table', { class: 'intel' },
              h('thead', null, h('tr', null, h('th', null, 'Tower'), h('th', { class: 'num' }, 'Lv'), h('th', { class: 'num' }, 'Dmg'), h('th', { class: 'num' }, 'Rng'), h('th', { class: 'num' }, 'HP'), h('th', null, ''))),
              h('tbody', null, ...towerRows))
          : h('p', { class: 'muted' }, 'No towers yet. Buy a turret kit and build on a cleared tile.'),
        h('p', { class: 'muted' }, 'Tap a tower on the map to see its range. Upgrades cost cash and also add hp.'),
      );
    },
  };
}
