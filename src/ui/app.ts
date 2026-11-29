import { apply } from '../core/apply';
import { resolveBattle } from '../core/battle';
import { score } from '../core/endgame';
import { fastForward } from '../core/fastForward';
import { finishBattle } from '../core/finishBattle';
import { newGame } from '../core/newGame';
import { GridFarmView } from '../view/GridFarmView';
import type { FarmView } from '../view/FarmView';
import { describeEvent } from './eventText';
import { actionsForTile } from './contextActions';
import { h } from './dom';
import { renderHud } from './hud';
import { actionLabel, describeTile } from './labels';
import { createMarketPanel } from './marketPanel';
import { loadGame, saveGame } from './persist';
import { renderTechPanel } from './techPanel';
import { createTicker } from './ticker';
import type { Action, GameEvent, GameState } from '../core/state';

/**
 * Battle hook (Task 12 replaces this with the overlay). T11 default: resolve instantly,
 * close the battle, and report the loss causes.
 */
export function onBattleStart(state: GameState): { state: GameState; events: GameEvent[]; lines: string[] } {
  const resolved = resolveBattle(state);
  const cause = resolved.battle?.losses.cause ?? [];
  const lines = cause.length ? cause : ['The wave was repelled with no losses.'];
  const closed = finishBattle(resolved);
  return { state: closed.state, events: closed.events, lines };
}

type Tab = 'market' | 'tech' | 'log';

export function bootState(search: string): GameState {
  const saved = loadGame();
  if (saved) return saved;
  const seedParam = Number(new URLSearchParams(search).get('seed'));
  const seed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : Math.floor(Math.random() * 2 ** 31);
  return newGame(seed);
}

export function startApp(root: HTMLElement): void {
  let state = bootState(location.search);
  let tab: Tab = 'market';
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  const hud = h('div', { class: 'hud' });
  const board = h('div', { class: 'board' });
  const ticker = createTicker();
  const market = createMarketPanel();
  const techEl = h('div', { class: 'tech-panel' });
  const panel = h('div', { class: 'panel' });
  const toast = h('div', { class: 'toast', role: 'status', hidden: true });
  const overlay = h('div', { class: 'overlay', hidden: true });
  const ff = h('button', { class: 'ff', onClick: () => doFastForward() }, 'Fast-forward ▶▶');
  const tabBtns = (['market', 'tech', 'log'] as Tab[]).map((t) =>
    h('button', { class: 'tab', 'data-tab': t, onClick: () => { tab = t; render(); } }, t[0]!.toUpperCase() + t.slice(1)),
  );

  const view: FarmView = new GridFarmView();
  view.mount(board);
  view.onTileTap(openSheet);

  root.replaceChildren(
    h('div', { class: 'game' }, hud, board, ticker.strip, ff, h('div', { class: 'tabs' }, ...tabBtns), panel),
    toast,
    overlay,
  );

  function showToast(lines: string | string[]): void {
    const list = Array.isArray(lines) ? lines : [lines];
    toast.replaceChildren(...list.map((l) => h('div', null, l)));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
  }

  function commit(next: GameState): void {
    state = next;
    saveGame(state);
    render();
  }

  function dispatch(action: Action): boolean {
    const r = apply(state, action);
    if (!r.ok) {
      showToast(r.error);
      return false;
    }
    commit(r.state);
    return true;
  }

  function doFastForward(): void {
    if (state.status !== 'playing') return;
    const ffr = fastForward(state);
    let next = ffr.state;
    const lines = [`Fast-forwarded ${ffr.days} day${ffr.days === 1 ? '' : 's'}.`, ...ffr.events.map(describeEvent)];
    if (next.battle) {
      const b = onBattleStart(next);
      next = b.state;
      lines.push(...b.events.map(describeEvent));
      showToast(b.lines);
      lines.push(...b.lines);
    }
    ticker.push(lines);
    commit(next);
  }

  function closeSheet(): void {
    overlay.hidden = true;
    overlay.replaceChildren();
  }

  function openSheet(x: number, y: number): void {
    if (state.status !== 'playing') return;
    const actions = actionsForTile(state, x, y);
    overlay.className = 'overlay sheet-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(
      h('div', { class: 'backdrop', onClick: closeSheet }),
      h('div', { class: 'sheet', role: 'dialog' },
        h('h3', null, `(${x}, ${y}) ${describeTile(state, x, y)}`),
        ...(actions.length
          ? actions.map((a) =>
              h('button', { class: 'sheet-btn', onClick: () => { closeSheet(); dispatch(a); } }, actionLabel(state, a)))
          : [h('p', null, 'Nothing to do here right now.')]),
        h('button', { class: 'sheet-btn secondary', onClick: closeSheet }, 'Close'),
      ),
    );
  }

  function renderEndModal(): void {
    if (state.status === 'playing') return;
    const won = state.status === 'won';
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(
      h('div', { class: 'modal', role: 'dialog' },
        h('h2', null, won ? 'You made it home!' : 'Game over'),
        h('p', null, won ? 'You bought a ticket home.' : state.lostReason === 'bankrupt' ? 'You went bankrupt.' : 'The farmhouse was destroyed.'),
        h('p', null, `Day ${state.day} · Score ${score(state)}`),
        h('button', { class: 'sheet-btn', onClick: () => { closeSheet(); commit(newGame(Math.floor(Math.random() * 2 ** 31))); } }, 'New run'),
      ),
    );
  }

  function render(): void {
    renderHud(hud, state);
    view.render(state, state.battle ?? undefined);
    ticker.render(state);
    ff.toggleAttribute('disabled', state.status !== 'playing');
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'market') {
      market.render(state, dispatch);
      panel.replaceChildren(market.el);
    } else if (tab === 'tech') {
      renderTechPanel(techEl, state, dispatch);
      panel.replaceChildren(techEl);
    } else {
      ticker.render(state);
      panel.replaceChildren(ticker.panel);
    }
    renderEndModal();
  }

  if (state.battle) {
    const b = onBattleStart(state);
    state = b.state;
    showToast(b.lines);
  }
  render();
}
