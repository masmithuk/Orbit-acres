import { h } from './dom';
import type { Leaderboard } from '../core/save';

export function renderStartScreen(opts: {
  canContinue: boolean;
  notice?: string;
  onNew(): void;
  onContinue(): void;
  onLeaderboard(): void;
}): HTMLElement {
  return h('div', { class: 'modal', role: 'dialog' },
    h('h1', null, 'Orbit Acres'),
    h('p', null, 'Farm the stars. Trade the harvest. Survive the aliens. Buy a ticket home.'),
    h('p', { class: 'rule' }, 'Rules: lose if the farmhouse falls or you go broke with nothing planted at day end. Win by buying the ticket home.'),
    opts.notice ? h('p', { class: 'note' }, opts.notice) : null,
    h('button', { class: 'sheet-btn', 'data-testid': 'new-run', onClick: opts.onNew }, 'New run'),
    opts.canContinue ? h('button', { class: 'sheet-btn', 'data-testid': 'continue', onClick: opts.onContinue }, 'Continue') : null,
    h('button', { class: 'sheet-btn secondary', onClick: opts.onLeaderboard }, 'Leaderboard'),
  );
}

export function renderLeaderboardView(lb: Leaderboard, onBack: () => void): HTMLElement {
  return h('div', { class: 'modal', role: 'dialog' },
    h('h2', null, 'Leaderboard'),
    ...(lb.entries.length
      ? lb.entries.slice(0, 10).map((e, i) =>
          h('p', { class: 'lb-row' }, `${i + 1}. ${e.score} pts · day ${e.day} · ${e.won ? 'won' : 'lost'}`))
      : [h('p', null, 'No runs yet.')]),
    h('button', { class: 'sheet-btn', onClick: onBack }, 'Back'),
  );
}
