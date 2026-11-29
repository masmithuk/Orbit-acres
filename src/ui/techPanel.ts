import { config, type TechBranch } from '../core/config';
import { apply } from '../core/apply';
import { hasTech } from '../core/tech';
import { h } from './dom';
import {
  DEFAULT_TECH_QUERY, filterTech, isDefaultTechQuery, sanitizeTechQuery, showTicket, sortTech, techRows, TECH_BRANCHES,
  type TechQuery, type TechRow, type TechSort, type TechStatusChip,
} from './listQuery';
import { loadUiState, saveUiState, UI_TECH_KEY } from './persist';
import type { Action, GameState } from '../core/state';

const BRANCH_TITLES: Record<TechBranch, string> = { farming: '🌾 Farming', defence: '🛡️ Defence', trade: '📈 Trade' };
const STATUS_CHIPS: [TechStatusChip, string][] = [
  ['all', 'All'], ['available', 'Available'], ['affordable', 'Affordable'], ['owned', 'Owned'], ['locked', 'Locked'],
];
const SORTS: [TechSort, string][] = [
  ['default', 'Default'], ['costAsc', 'Cost low→high'], ['costDesc', 'Cost high→low'], ['name', 'Name A–Z'],
];

export interface TechPanel {
  el: HTMLElement;
  render(state: GameState, dispatch: (a: Action) => void): void;
}

/** Tech tab: a persistent toolbar (search, status chips, branch toggles, sort) above the tech list. */
export function createTechPanel(): TechPanel {
  const el = h('div', { class: 'tech-panel' });
  const rows = techRows();
  let query: TechQuery = loadUiState(UI_TECH_KEY, sanitizeTechQuery, DEFAULT_TECH_QUERY);
  let cur: { state: GameState; dispatch: (a: Action) => void } | null = null;
  const setQuery = (patch: Partial<TechQuery>) => { query = { ...query, ...patch }; saveUiState(UI_TECH_KEY, query); draw(); };

  // Built once and kept across draws so the search box keeps focus, text and caret on every re-render.
  const search = h('input', {
    class: 'list-search', type: 'search', placeholder: 'Search tech', 'aria-label': 'Search tech',
    'data-testid': 'tech-search', value: query.search, autocomplete: 'off',
  });
  search.addEventListener('input', () => setQuery({ search: search.value }));
  const sortSel = h('select', { class: 'list-sort', 'aria-label': 'Sort tech', 'data-testid': 'tech-sort' },
    ...SORTS.map(([v, l]) => h('option', { value: v }, l)));
  sortSel.addEventListener('change', () => setQuery({ sort: sortSel.value as TechSort }));
  const statusBtns = STATUS_CHIPS.map(([id, label]) => ({
    id, b: h('button', { class: 'chip list-chip', 'data-testid': `tech-chip-${id}`, onClick: () => setQuery({ status: id }) }, label),
  }));
  const branchBtns = TECH_BRANCHES.map((id) => ({
    id,
    b: h('button', {
      class: 'chip list-chip', 'data-testid': `tech-branch-${id}`,
      onClick: () => setQuery({ branches: { ...query.branches, [id]: !query.branches[id] } }),
    }, BRANCH_TITLES[id]),
  }));
  const toolbar = h('div', { class: 'list-toolbar', 'data-testid': 'tech-toolbar' },
    h('div', { class: 'list-toolrow' }, search, sortSel),
    h('div', { class: 'list-chips', role: 'group', 'aria-label': 'Filter by status' }, ...statusBtns.map((c) => c.b)),
    h('div', { class: 'list-chips', role: 'group', 'aria-label': 'Branches' }, ...branchBtns.map((c) => c.b)));
  const body = h('div', { class: 'tech-body' });
  el.append(toolbar, body);

  function techButton(state: GameState, dispatch: (a: Action) => void, r: TechRow): HTMLElement {
    const node = config.tech[r.id]!;
    const owned = hasTech(state, r.id);
    const missing = node.requires.filter((q) => !hasTech(state, q));
    const status = owned
      ? 'owned'
      : missing.length
        ? `locked: needs ${missing.map((q) => config.tech[q]?.name ?? q).join(', ')}`
        : 'available';
    return h('button', {
      class: `tech ${owned ? 'owned' : missing.length ? 'locked' : 'available'}`,
      'data-testid': `tech-${r.id}`,
      disabled: owned || !apply(state, { type: 'research', tech: r.id }).ok,
      onClick: () => dispatch({ type: 'research', tech: r.id }),
    },
      h('strong', null, node.name),
      h('span', null, node.desc),
      h('em', null, owned ? 'Owned ✓' : `${node.cost} cash · ${status}`),
    );
  }

  function draw(): void {
    if (!cur) return;
    const { state, dispatch } = cur;
    if (search.value !== query.search) search.value = query.search;
    sortSel.value = query.sort;
    for (const c of statusBtns) { c.b.classList.toggle('on', c.id === query.status); c.b.setAttribute('aria-pressed', String(c.id === query.status)); }
    for (const c of branchBtns) { c.b.classList.toggle('on', query.branches[c.id]); c.b.setAttribute('aria-pressed', String(query.branches[c.id])); }
    toolbar.classList.toggle('filtered', !isDefaultTechQuery(query));

    const ticket = h('button', {
      class: 'tech ticket', 'data-testid': 'tech-ticket',
      disabled: !apply(state, { type: 'buyTicket' }).ok,
      onClick: () => dispatch({ type: 'buyTicket' }),
    },
      h('strong', null, '🎫 Buy ticket home'),
      h('span', null, 'Win the game.'),
      h('em', null, hasTech(state, 'ticketLicence') ? `${config.ticketPrice} cash` : 'Needs Ticket Licence'),
    );
    const shown = filterTech(state, rows, query);
    const ticketShown = showTicket(query);
    const flat = query.sort !== 'default';
    const content: HTMLElement[] = [];
    if (!shown.length && !ticketShown) {
      content.push(h('div', { class: 'list-empty', 'data-testid': 'tech-empty' },
        h('p', null, 'No tech matches'),
        h('button', { 'data-testid': 'tech-clear-filters', onClick: () => { search.value = ''; setQuery({ ...DEFAULT_TECH_QUERY, branches: { ...DEFAULT_TECH_QUERY.branches } }); } }, 'Clear filters')));
    }
    if (flat) {
      content.push(...sortTech(state, shown, query).map((r) => techButton(state, dispatch, r)));
      if (ticketShown) content.push(ticket); // the ticket has no tech node: it sits at the bottom of a flat list
    } else {
      for (const b of TECH_BRANCHES) {
        const inBranch = shown.filter((r) => r.branch === b);
        if (!inBranch.length && !(b === 'trade' && ticketShown)) continue;
        content.push(h('section', { class: 'branch' },
          h('h3', null, BRANCH_TITLES[b]),
          ...inBranch.map((r) => techButton(state, dispatch, r)),
          b === 'trade' && ticketShown ? ticket : null));
      }
    }
    body.replaceChildren(...content);
  }

  return {
    el,
    render(state, dispatch) {
      cur = { state, dispatch };
      draw();
    },
  };
}
