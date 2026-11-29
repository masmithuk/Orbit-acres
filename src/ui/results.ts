import { score } from '../core/endgame';
import { h } from './dom';
import type { GameState, StructureType } from '../core/state';

export const AWAY_NOTE = 'Wave finished while you were away';

/** Lines summarising a finished battle (pure, testable). */
export function resultLines(state: GameState): string[] {
  const l = state.battle?.losses;
  if (!l) return [];
  const byType = new Map<StructureType, number>();
  for (const t of l.structuresLost) byType.set(t, (byType.get(t) ?? 0) + 1);
  const lost = [...byType].map(([t, n]) => `${n} ${t}`).join(', ');
  return [
    `Crops eaten: ${l.cropsEaten}`,
    `Structures lost: ${lost || 'none'}`,
    `Goods lost: ${l.goodsLost}`,
    ...(l.cause.length ? l.cause : ['The wave was repelled with no losses.']),
  ];
}

export function renderResults(state: GameState, opts: { note?: string; onContinue(): void }): HTMLElement {
  return h('div', { class: 'modal', role: 'dialog', 'data-testid': 'results' },
    h('h2', null, `Wave ${state.nextWave.index} results`),
    opts.note ? h('p', { class: 'note' }, opts.note) : null,
    ...resultLines(state).map((l) => h('p', { class: 'result-line' }, l)),
    h('button', { class: 'sheet-btn', 'data-testid': 'results-continue', onClick: opts.onContinue }, 'Continue'),
  );
}

export function renderEnd(state: GameState, opts: { onNew(): void; onLeaderboard(): void }): HTMLElement {
  const won = state.status === 'won';
  return h('div', { class: 'modal', role: 'dialog', 'data-testid': 'game-over' },
    h('h2', null, won ? 'You made it home!' : 'Game over'),
    h('p', null, won ? 'You bought a ticket home.' : state.lostReason === 'bankrupt' ? 'You went bankrupt.' : 'The farmhouse was destroyed.'),
    h('p', null, `Day ${state.day} · Score ${score(state)}`),
    h('button', { class: 'sheet-btn', onClick: opts.onNew }, 'New run'),
    h('button', { class: 'sheet-btn secondary', onClick: opts.onLeaderboard }, 'Leaderboard'),
  );
}
