import { apply } from '../core/apply';
import { runBatch, summarizeBatch } from '../core/batch';
import { config } from '../core/config';
import { score } from '../core/endgame';
import { finishBattle } from '../core/finishBattle';
import { newGame } from '../core/newGame';
import { addEntry, deserialize } from '../core/save';
import { tick } from '../core/tick';
import { GridFarmView } from '../view/GridFarmView';
import type { FarmView } from '../view/FarmView';
import { renderBulkBar, renderBulkPreview, renderSelectionPanel, selectionStatus, type BulkOption } from './bulkBar';
import { bootState, CORRUPT_NOTICE, noticeFor, pickSeed } from './boot';
import { stepBattleFlow } from './battleFlow';
import { createBattleBar } from './battleScreen';
import { actionsForTile, blockedReason, demolishBlockedReason, LANDING_NOTE, nextSelection, unusableReasons, upgradeBlockedReason } from './contextActions';
import { h } from './dom';
import { describeEvent } from './eventText';
import { renderHud } from './hud';
import { goodInfo, structureInfo } from './goodInfo';
import { actionLabel, describeTile } from './labels';
import { createMarketPanel } from './marketPanel';
import { clearGame, loadLeaderboard, readSaveRaw, saveGame, saveLeaderboard } from './persist';
import { createPriceTracker } from './priceTracker';
import { paint, selectAllCleared, toggle, type Selection } from './selection';
import { AWAY_NOTE, renderEnd, renderResults } from './results';
import { renderLeaderboardView, renderStartScreen } from './startScreen';
import { createTechPanel } from './techPanel';
import { plainName, renderStorageView } from './storageView';
import { createTicker } from './ticker';
import type { Action, GameState, GoodId } from '../core/state';
import { levelOf } from '../core/structures';
import { createWavePanel } from './wavePanel';

type Tab = 'market' | 'wave' | 'tech' | 'log';

export function startApp(root: HTMLElement): void {
  const seedParam = Number(new URLSearchParams(location.search).get('seed'));
  let state: GameState = newGame(pickSeed(seedParam));
  let tab: Tab = 'market';
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let battleTimer: ReturnType<typeof setInterval> | undefined;
  /** Battle speed multiplier (one of config.battle.speeds) and pause flag. */
  let speed = 1;
  let paused = false;
  /** Results screen pending for the current finished battle (null when none). */
  let resultsNote: string | null = null;
  let resultsOpen = false;
  let endRecorded = false;
  /** Tile whose action panel is open; persists across re-renders until another tap or an action. */
  let selected: { x: number; y: number } | null = null;
  /** Select mode: taps/drags pick many tiles (indices) for bulk actions. */
  let selectMode = false;
  let picked: Selection = new Set();
  let paintMode: 'add' | 'remove' = 'add';
  /** Id of the open bulk sub-menu (e.g. "Plant all ▾"), or null. */
  let openMenu: string | null = null;
  /** True while the HUD's storage dialog is open (re-drawn on every render so it stays live). */
  let storageOpen = false;

  const hud = h('div', { class: 'hud' });
  const board = h('div', { class: 'board' });
  const legend = h('p', { class: 'map-legend', 'data-testid': 'map-legend' }, h('span', { class: 'legend-swatch', 'aria-hidden': 'true' }), LANDING_NOTE);
  const ticker = createTicker();
  const market = createMarketPanel();
  const prices = createPriceTracker();
  const techPanel = createTechPanel();
  const bulkBar = h('div', { class: 'bulk-bar', 'data-testid': 'bulk-bar' });
  const tilePanel = h('section', { class: 'tile-panel', 'data-testid': 'tile-panel', hidden: true });
  const panel = h('div', { class: 'panel' });
  const toast = h('div', { class: 'toast', role: 'status', 'data-testid': 'toast', hidden: true });
  const overlay = h('div', { class: 'overlay', hidden: true });
  const nextDay = h('button', { class: 'next-day', 'data-testid': 'next-day', onClick: () => doNextDay() }, 'Next day ▶');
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
    onSpeed: (x) => {
      speed = x;
      paused = false;
      startTimer();
      render();
    },
    onPause: () => {
      paused = !paused;
      if (paused) stopTimer();
      else startTimer();
      render();
    },
  });
  battleBar.el.hidden = true;
  const wavePanel = createWavePanel();
  const tabBtns = (['market', 'wave', 'tech', 'log'] as Tab[]).map((t) =>
    h('button', { class: 'tab', 'data-tab': t, onClick: () => { tab = t; openMenu = null; render(); } }, t[0]!.toUpperCase() + t.slice(1)),
  );

  const view: FarmView = new GridFarmView();
  view.mount(board);
  view.onTileTap(selectTile);
  view.onTilePaint(paintTile);

  root.replaceChildren(
    h('div', { class: 'game' },
      h('div', { class: 'map-col' }, board, legend),
      h('div', { class: 'side-col' }, hud, bulkBar, tilePanel, battleBar.el, ticker.strip, nextDay, h('div', { class: 'tabs' }, ...tabBtns), panel)),
    toast,
    overlay,
  );

  function showToast(lines: string | string[], ms = 4000): void {
    const list = Array.isArray(lines) ? lines : [lines];
    toast.replaceChildren(...list.map((l) => h('div', null, l)));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, ms);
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

  /** Exactly one tick (one day); the ticker shows that day's events. A wave arrival starts the battle. */
  function doNextDay(): void {
    if (state.status !== 'playing' || state.battle) return;
    const r = tick(state);
    openMenu = null;
    ticker.push([`Day ${r.state.day}.`, ...r.events.map(describeEvent)]);
    state = r.state;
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
    if (paused) return;
    const ms = Math.round(config.battle.stepMs / speed);
    view.setStepMs(ms);
    battleTimer = setInterval(stepBattle, ms);
  }

  /** Wave-start autosave, then animate the battle. */
  function startBattleFlow(): void {
    paused = false;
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
    storageOpen = false;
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
    storageOpen = false;
    overlay.hidden = true;
    overlay.replaceChildren();
  }

  /** Confirm dialog for purchases: only Confirm runs `onConfirm`. */
  function confirmDialog(message: string, onConfirm: () => void, warnings: string[] = [], info = ''): void {
    storageOpen = false;
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(
      h('div', { class: 'modal', role: 'dialog', 'data-testid': 'confirm-dialog' },
        h('p', null, message),
        ...(info ? [h('p', { class: 'good-stats', 'data-testid': 'confirm-stats' }, info)] : []),
        ...warnings.map((w) => h('p', { class: 'warn-line', 'data-testid': 'confirm-warning' }, `⚠ ${w}`)),
        h('button', { class: 'sheet-btn', 'data-testid': 'confirm-buy', onClick: () => { closeOverlay(); onConfirm(); } }, 'Confirm'),
        h('button', { class: 'sheet-btn secondary', 'data-testid': 'cancel-buy', onClick: closeOverlay }, 'Cancel'),
      ),
    );
  }

  const storageHandlers = {
    onSellAll: (good: GoodId, qty: number) => { dispatch({ type: 'sell', good, qty }); },
    onMarket: (good: GoodId) => {
      closeOverlay();
      tab = 'market';
      openMenu = null;
      market.setSearch(plainName(good));
      render();
      panel.scrollIntoView?.({ block: 'start' });
    },
  };

  /** Storage contents as a dialog (HUD tap); redrawn by render() while open, keeping scroll position. */
  function showStorage(): void {
    if (state.battle || state.status !== 'playing') {
      showToast('Battle in progress');
      return;
    }
    const scroll = overlay.querySelector('.storage-modal')?.scrollTop ?? 0;
    storageOpen = true;
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(
      h('div', { class: 'modal storage-modal', role: 'dialog', 'aria-label': 'Storage', 'data-testid': 'storage-dialog' },
        h('h3', null, 'Storage'),
        renderStorageView(state, storageHandlers),
        h('button', { class: 'sheet-btn secondary', 'data-testid': 'storage-close', onClick: closeOverlay }, 'Close')));
    const modal = overlay.querySelector('.storage-modal');
    if (modal) modal.scrollTop = scroll;
  }

  function selectTile(x: number, y: number): void {
    if (state.status !== 'playing' || state.battle) return;
    selected = nextSelection(selected, x, y);
    render();
  }

  // ---- bulk actions / select mode ----------------------------------------------------------

  function setSelectMode(on: boolean): void {
    selectMode = on;
    selected = null;
    picked = new Set();
    openMenu = null;
    render();
  }

  function paintTile(x: number, y: number, phase: 'start' | 'over'): void {
    if (!selectMode || state.status !== 'playing' || state.battle) return;
    const i = y * state.map.w + x;
    if (phase === 'start') {
      paintMode = picked.has(i) ? 'remove' : 'add';
      picked = toggle(picked, i);
    } else {
      picked = paint(picked, i, paintMode);
    }
    render();
  }

  /** Preview a bulk action (dry run on the current state); Confirm re-runs it and commits. */
  function runBulk(opt: BulkOption): void {
    const actions = opt.actions ?? [];
    if (state.battle) {
      showToast('Battle in progress');
      return;
    }
    openMenu = null;
    const preview = runBatch(state, actions);
    const lines = summarizeBatch(state, preview.state, preview.done, preview.failed).lines;
    storageOpen = false;
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderBulkPreview(opt.title, lines, preview.done.length > 0, () => {
      closeOverlay();
      if (state.battle) return;
      const before = state;
      const r = runBatch(before, actions);
      const result = summarizeBatch(before, r.state, r.done, r.failed).lines;
      ticker.push([`${opt.title}: ${result.join('; ')}`]);
      commit(r.state);
      showToast(result, 6000);
    }, closeOverlay));
    render();
  }

  function renderBulk(): void {
    const playing = state.status === 'playing';
    if (state.battle || !playing) {
      selectMode = false;
      picked = new Set();
      openMenu = null;
    }
    const handlers = {
      openMenu,
      disabled: !playing || state.battle !== null,
      onMenu: (id: string | null) => { openMenu = id; render(); },
      onRun: runBulk,
    };
    bulkBar.hidden = !playing;
    if (playing) renderBulkBar(bulkBar, { ...handlers, state, selectMode, onToggleSelect: () => setSelectMode(!selectMode) });
    view.setSelectMode(selectMode);
    view.setPicked(picked);
    if (!selectMode) return;
    tilePanel.hidden = false;
    renderSelectionPanel(tilePanel, {
      ...handlers,
      state,
      selection: picked,
      onSelectAllCleared: () => { picked = selectAllCleared(state); render(); },
      onClearSelection: () => { picked = new Set(); render(); },
    });
  }

  /** Flavour + stats line for a crop or part-built structure tile. */
  function tileInfo(x: number, y: number): HTMLElement[] {
    const t = state.map.tiles[y * state.map.w + x];
    const good = t?.crop?.id ?? (t?.structure ? config.structures[t.structure.type].part : undefined);
    if (!good) return [];
    const info = goodInfo(state, good);
    // Built structures show their own stats (not "Builds a ...", which describes the kit).
    const stats = t?.structure ? structureInfo(state, t.structure.type, t.structure.hp, levelOf(t.structure)) : info.stats;
    return [h('p', { class: 'good-info', 'data-testid': 'tile-info' },
      h('span', { class: 'good-flavour' }, info.flavour), h('span', { class: 'good-stats' }, stats))];
  }

  function isStorageTile(x: number, y: number): boolean {
    const type = state.map.tiles[y * state.map.w + x]?.structure?.type;
    return type === 'silo' || type === 'farmhouse';
  }

  function renderTilePanel(): void {
    if (selectMode) return; // renderBulk owns the panel in select mode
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
    const noDemolish = demolishBlockedReason(state, x, y);
    if (noDemolish) why.push(noDemolish);
    const noUpgrade = upgradeBlockedReason(state, x, y);
    if (noUpgrade) why.push(noUpgrade);
    tilePanel.hidden = false;
    tilePanel.replaceChildren(
      h('h3', null, `(${x}, ${y}) ${describeTile(state, x, y)}`),
      h('p', { class: 'selection-status', 'data-testid': 'tile-status' }, selectionStatus(state, [{ x, y }]).join(' · ')),
      ...tileInfo(x, y),
      ...(isStorageTile(x, y) ? [renderStorageView(state, storageHandlers)] : []),
      ...(reason ? [h('p', { class: 'blocked' }, reason)] : []),
      ...(actions.length
        ? actions.map((a) =>
            h('button', { class: 'sheet-btn', onClick: () => { const prev = selected; selected = null; if (!dispatch(a)) { selected = prev; render(); } } }, actionLabel(state, a)))
        : []),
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
    storageOpen = false;
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderEnd(state, { onNew: () => enter(newGame(pickSeed(seedParam))), onLeaderboard: showLeaderboard }));
  }

  function showLeaderboard(): void {
    storageOpen = false;
    overlay.className = 'overlay modal-wrap';
    overlay.hidden = false;
    overlay.replaceChildren(renderLeaderboardView(loadLeaderboard(), () => (state.status === 'playing' ? showStart() : renderEndModal())));
  }

  function showStart(notice?: string): void {
    const raw = readSaveRaw();
    const loaded = raw === null ? null : deserialize(raw);
    const valid = loaded !== null && 'state' in loaded;
    const staleNotice = notice ?? (loaded !== null && 'error' in loaded ? noticeFor(loaded.error) : undefined);
    if (loaded !== null && 'error' in loaded && loaded.error === 'tampered') clearGame();
    storageOpen = false;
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
    speed = 1;
    paused = false;
    endRecorded = false;
    resultsNote = opts.resumed ? AWAY_NOTE : null;
    resultsOpen = false;
    prices.reset();
    state = next;
    selected = null;
    selectMode = false;
    picked = new Set();
    openMenu = null;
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
    renderHud(hud, state, showStorage);
    renderBulk();
    renderTilePanel();
    view.setSelected(selected);
    view.render(state, state.battle ?? undefined);
    ticker.render(state);
    const inBattle = state.battle !== null;
    nextDay.toggleAttribute('disabled', state.status !== 'playing' || inBattle);
    battleBar.el.hidden = !inBattle || state.battle?.done === true;
    if (inBattle) battleBar.update(state, speed, paused);
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'market') {
      market.render(state, dispatch, prices.prev(), confirmDialog);
      if (panel.firstChild !== market.el || panel.childNodes.length !== 1) panel.replaceChildren(market.el);
    } else if (tab === 'wave') {
      wavePanel.render(state, dispatch);
      if (panel.firstChild !== wavePanel.el || panel.childNodes.length !== 1) panel.replaceChildren(wavePanel.el);
    } else if (tab === 'tech') {
      techPanel.render(state, dispatch);
      if (panel.firstChild !== techPanel.el || panel.childNodes.length !== 1) panel.replaceChildren(techPanel.el);
    } else {
      ticker.render(state);
      panel.replaceChildren(ticker.panel);
    }
    if (storageOpen) {
      if (state.battle || state.status !== 'playing') closeOverlay();
      else showStorage();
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
