import { apply } from '../core/apply';
import { config } from '../core/config';
import { score } from '../core/endgame';
import { fastForward } from '../core/fastForward';
import { finishBattle } from '../core/finishBattle';
import { newGame } from '../core/newGame';
import { addEntry, deserialize } from '../core/save';
import { GridFarmView } from '../view/GridFarmView';
import type { FarmView } from '../view/FarmView';
import { bootState, CORRUPT_NOTICE, pickSeed } from './boot';
import { stepBattleFlow } from './battleFlow';
import { createBattleBar } from './battleScreen';
import { actionsForTile, blockedReason, nextSelection, unusableReasons } from './contextActions';
import { h } from './dom';
import { describeEvent } from './eventText';
import { renderHud } from './hud';
import { actionLabel, describeTile } from './labels';
import { createMarketPanel } from './marketPanel';
import { clearGame, loadLeaderboard, readSaveRaw, saveGame, saveLeaderboard } from './persist';
import { createPriceTracker } from './priceTracker';
import { AWAY_NOTE, renderEnd, renderResults } from './results';
import { renderLeaderboardView, renderStartScreen } from './startScreen';
import { renderTechPanel } from './techPanel';
import { createTicker } from './ticker';
import type { Action, GameState } from '../core/state';

type Tab = 'market' | 'tech' | 'log';

export function startApp(root: HTMLElement): void {
  const seedParam = Number(new URLSearchParams(location.search).get('seed'));
  let state: GameState = newGame(pickSeed(seedParam));
  let tab: Tab = 'market';
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let battleTimer: ReturnType<typeof setInterval> | undefined;
  let fast = false;
  /** Results screen pending for the current finished battle (null when none). */
  let resultsNote: string | null = null;
  let resultsOpen = false;
  let endRecorded = false;
  /** Tile whose action panel is open; persists across re-renders until another tap or an action. */
  let selected: { x: number; y: number } | null = null;

  const hud = h('div', { class: 'hud' });
  const board = h('div', { class: 'board' });
  const ticker = createTicker();
  const market = createMarketPanel();
  const prices = createPriceTracker();
  const techEl = h('div', { class: 'tech-panel' });
  const tilePanel = h('section', { class: 'tile-panel', 'data-testid': 'tile-panel', hidden: true });
  const panel = h('div', { class: 'panel' });
  const toast = h('div', { class: 'toast', role: 'status', hidden: true });
  const overlay = h('div', { class: 'overlay', hidden: true });
  const ff = h('button', { class: 'ff', 'data-testid': 'ff', onClick: () => doFastForward() }, 'Fast-forward ▶▶');
  const battleBar = createBattleBar({
    onPanic: (kind) => {
      const r = apply(state, { type: 'panic', kind });
      if (!r.ok) {
        showToast(r.error);
        return;
      }
      state = r.state;
      render();
    },
    onSpeed: () => {
      fast = !fast;
      startTimer();
      render();
    },
  });
  battleBar.el.hidden = true;
  const tabBtns = (['market', 'tech', 'log'] as Tab[]).map((t) =>
    h('button', { class: 'tab', 'data-tab': t, onClick: () => { tab = t; render(); } }, t[0]!.toUpperCase() + t.slice(1)),
  );

  const view: FarmView = new GridFarmView();
  view.mount(board);
  view.onTileTap(selectTile);

  root.replaceChildren(
    h('div', { class: 'game' }, hud, board, tilePanel, battleBar.el, ticker.strip, ff, h('div', { class: 'tabs' }, ...tabBtns), panel),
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
    if (state.battle) {
      showToast('Battle in progress');
      return false;
    }
    const r = apply(state, action);
    if (!r.ok) {
      showToast(r.error);
      return false;
    }
    commit(r.state);
    return true;
  }

  function doFastForward(): void {
    if (state.status !== 'playing' || state.battle) return;
    const ffr = fastForward(state);
    const lines = [`Fast-forwarded ${ffr.days} day${ffr.days === 1 ? '' : 's'}.`, ...ffr.events.map(describeEvent)];
    ticker.push(lines);
    state = ffr.state;
    if (state.battle) {
      startBattleFlow();
    } else {
      commit(state);
    }
  }

  // ---- battle -------------------------------------------------------------

  function stopTimer(): void {
    clearInterval(battleTimer);
    battleTimer = undefined;
  }

  function startTimer(): void {
    stopTimer();
    battleTimer = setInterval(stepBattle, fast ? config.battle.fastStepMs : config.battle.stepMs);
  }

  /** Wave-start autosave, then animate the battle. */
  function startBattleFlow(): void {
    saveGame(state);
    render();
    startTimer();
  }

  function stepBattle(): void {
    const r = stepBattleFlow(state, saveGame);
    state = r.state;
    if (r.finished) stopTimer();
    render();
  }

  function showResults(): void {
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderResults(state, { note: resultsNote ?? undefined, onContinue: continueFromResults }));
  }

  function continueFromResults(): void {
    resultsNote = null;
    resultsOpen = false;
    closeOverlay();
    const r = finishBattle(state);
    ticker.push(r.events.map(describeEvent));
    // A lost game leaves the battle set; drop it so the game-over screen replaces the results.
    commit(r.state.status === 'lost' ? { ...r.state, battle: null } : r.state);
  }

  // ---- overlay / tile panel --------------------------------------------------------------

  function closeOverlay(): void {
    overlay.hidden = true;
    overlay.replaceChildren();
  }

  /** Confirm dialog for purchases: only Confirm runs `onConfirm`. */
  function confirmDialog(message: string, onConfirm: () => void): void {
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(
      h('div', { class: 'modal', role: 'dialog', 'data-testid': 'confirm-dialog' },
        h('p', null, message),
        h('button', { class: 'sheet-btn', 'data-testid': 'confirm-buy', onClick: () => { closeOverlay(); onConfirm(); } }, 'Confirm'),
        h('button', { class: 'sheet-btn secondary', 'data-testid': 'cancel-buy', onClick: closeOverlay }, 'Cancel'),
      ),
    );
  }

  function selectTile(x: number, y: number): void {
    if (state.status !== 'playing' || state.battle) return;
    selected = nextSelection(selected, x, y);
    render();
  }

  function renderTilePanel(): void {
    if (state.battle) selected = null;
    if (!selected || state.status !== 'playing') {
      selected = null;
      tilePanel.hidden = true;
      tilePanel.replaceChildren();
      return;
    }
    const { x, y } = selected;
    const reason = blockedReason(state, x, y);
    const actions = actionsForTile(state, x, y);
    const why = unusableReasons(state, x, y);
    tilePanel.hidden = false;
    tilePanel.replaceChildren(
      h('h3', null, `(${x}, ${y}) ${describeTile(state, x, y)}`),
      ...(reason ? [h('p', { class: 'blocked' }, reason)] : []),
      ...(actions.length
        ? actions.map((a) =>
            h('button', { class: 'sheet-btn', onClick: () => { const prev = selected; selected = null; if (!dispatch(a)) { selected = prev; render(); } } }, actionLabel(state, a)))
        : reason || why.length ? [] : [h('p', null, 'Nothing to do here right now.')]),
      ...why.map((w) => h('p', { class: 'blocked', 'data-testid': 'panel-why' }, w)),
    );
  }

  // ---- end / start screens -------------------------------------------------

  function recordEnd(): void {
    if (endRecorded) return;
    endRecorded = true;
    saveLeaderboard(addEntry(loadLeaderboard(), {
      score: score(state),
      day: state.day,
      won: state.status === 'won',
      at: new Date().toISOString(),
    }));
    clearGame();
  }

  function renderEndModal(): void {
    recordEnd();
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderEnd(state, { onNew: () => enter(newGame(pickSeed(seedParam))), onLeaderboard: showLeaderboard }));
  }

  function showLeaderboard(): void {
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderLeaderboardView(loadLeaderboard(), () => (state.status === 'playing' ? showStart() : renderEndModal())));
  }

  function showStart(notice?: string): void {
    const raw = readSaveRaw();
    const valid = raw !== null && 'state' in deserialize(raw);
    const staleNotice = notice ?? (raw !== null && !valid ? CORRUPT_NOTICE : undefined);
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderStartScreen({
      canContinue: valid,
      notice: staleNotice,
      onNew: () => enter(newGame(pickSeed(seedParam))),
      onContinue: continueSaved,
      onLeaderboard: showLeaderboard,
    }));
  }

  /** Begins play from `next` (optionally via a finished battle's results screen). */
  function enter(next: GameState, opts: { resumed?: boolean; notice?: string } = {}): void {
    stopTimer();
    fast = false;
    endRecorded = false;
    resultsNote = opts.resumed ? AWAY_NOTE : null;
    resultsOpen = false;
    prices.reset();
    state = next;
    selected = null;
    closeOverlay();
    saveGame(state);
    if (!opts.resumed && next.battle === null && next.day === 1) ticker.push([config.guidance.landing(next.nextWave.day)]);
    render();
    if (opts.notice) showToast(opts.notice);
  }

  function continueSaved(): void {
    const boot = bootState(readSaveRaw());
    try {
      enter(boot.state, { resumed: boot.resumedBattle, notice: boot.notice });
    } catch {
      clearGame();
      enter(newGame(pickSeed(seedParam)), { notice: CORRUPT_NOTICE });
    }
  }

  function render(): void {
    prices.observe(state);
    renderHud(hud, state);
    renderTilePanel();
    view.setSelected(selected);
    view.render(state, state.battle ?? undefined);
    ticker.render(state);
    const inBattle = state.battle !== null;
    ff.toggleAttribute('disabled', state.status !== 'playing' || inBattle);
    battleBar.el.hidden = !inBattle || state.battle?.done === true;
    if (inBattle) battleBar.update(state, fast);
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'market') {
      market.render(state, dispatch, prices.prev(), confirmDialog);
      if (panel.firstChild !== market.el || panel.childNodes.length !== 1) panel.replaceChildren(market.el);
    } else if (tab === 'tech') {
      renderTechPanel(techEl, state, dispatch);
      panel.replaceChildren(techEl);
    } else {
      ticker.render(state);
      panel.replaceChildren(ticker.panel);
    }
    if (state.battle?.done) {
      if (!resultsOpen) {
        resultsOpen = true;
        showResults();
      }
    } else if (state.status !== 'playing' && !state.battle) {
      renderEndModal();
    }
  }

  // Boot: the start screen decides what to load. Nothing is saved until the player picks.
  render();
  showStart();
}
