import { config, type TechBranch } from '../core/config';
import { apply } from '../core/apply';
import { hasTech } from '../core/tech';
import { h } from './dom';
import type { Action, GameState } from '../core/state';

const BRANCHES: { id: TechBranch; title: string }[] = [
  { id: 'farming', title: '🌾 Farming' },
  { id: 'defence', title: '🛡️ Defence' },
  { id: 'trade', title: '📈 Trade' },
];

export function renderTechPanel(el: HTMLElement, state: GameState, dispatch: (a: Action) => void): void {
  const ids = Object.keys(config.tech);
  el.replaceChildren(
    ...BRANCHES.map((b) =>
      h('section', { class: 'branch' },
        h('h3', null, b.title),
        ...ids
          .filter((id) => config.tech[id]?.branch === b.id)
          .map((id) => {
            const node = config.tech[id]!;
            const owned = hasTech(state, id);
            const missing = node.requires.filter((r) => !hasTech(state, r));
            const status = owned
              ? 'owned'
              : missing.length
                ? `locked: needs ${missing.map((r) => config.tech[r]?.name ?? r).join(', ')}`
                : 'available';
            return h('button', {
              class: `tech ${owned ? 'owned' : missing.length ? 'locked' : 'available'}`,
              disabled: owned || !apply(state, { type: 'research', tech: id }).ok,
              onClick: () => dispatch({ type: 'research', tech: id }),
            },
              h('strong', null, node.name),
              h('span', null, node.desc),
              h('em', null, owned ? 'Owned ✓' : `${node.cost} cash · ${status}`),
            );
          }),
        b.id === 'trade'
          ? h('button', {
              class: 'tech ticket',
              disabled: !apply(state, { type: 'buyTicket' }).ok,
              onClick: () => dispatch({ type: 'buyTicket' }),
            },
              h('strong', null, '🎫 Buy ticket home'),
              h('span', null, 'Win the game.'),
              h('em', null, hasTech(state, 'ticketLicence') ? `${config.ticketPrice} cash` : 'Needs Ticket Licence'),
            )
          : null,
      ),
    ),
  );
}
