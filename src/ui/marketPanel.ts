import { config } from '../core/config';
import { buyPrice, findSupplier, forecastTrend, quote, sellPrice } from '../core/market';
import { siloCapacity, siloUsed } from '../core/storage';
import { techModifiers } from '../core/tech';
import { buyWarnings, needsResearch, tradeOnly } from './buyWarnings';
import { h } from './dom';
import { goodInfo } from './goodInfo';
import { goodLabel } from './labels';
import {
  filterGoods, isDefaultMarketQuery, sanitizeMarketQuery, sortGoods, DEFAULT_MARKET_QUERY,
  type GoodChip, type GoodRow, type GoodSection, type GoodSort, type MarketQuery,
} from './listQuery';
import { loadUiState, saveUiState, UI_MARKET_KEY } from './persist';
import { DEFAULT_SUPPLIER, supplierChips } from './supplierChips';
import type { Action, GameState, GoodId, SupplierId } from '../core/state';

const GOODS = Object.keys(config.market.basePrices) as GoodId[];
const isCrop = (g: GoodId) => Object.hasOwn(config.crops, g);
/** Market sections; every good can be bought and sold. */
const SECTIONS: { title: string; goods: GoodId[] }[] = [
  { title: 'Seeds', goods: GOODS.filter((g) => g.startsWith('seed:')) },
  { title: 'Parts', goods: GOODS.filter((g) => !g.startsWith('seed:') && !isCrop(g)) },
  { title: 'Produce', goods: GOODS.filter(isCrop) },
];
const CHIP_LABELS: [GoodChip, string][] = [
  ['all', 'All'], ['seeds', 'Seeds'], ['parts', 'Parts'], ['produce', 'Produce'], ['held', 'Held'], ['affordable', 'Affordable'],
];
const SORT_LABELS: [GoodSort, string][] = [
  ['default', 'Default (sections)'], ['name', 'Name A–Z'], ['priceAsc', 'Price low→high'], ['priceDesc', 'Price high→low'],
  ['rise', 'Biggest rise %'], ['fall', 'Biggest fall %'], ['held', 'Most held'],
];
const TREND = { up: '▲', down: '▼', flat: '▬' } as const;

export interface MarketPanel {
  el: HTMLElement;
  /** Pre-fill the search box and show all chips (the sort is kept) (used by the storage view's "Market" link). */
  setSearch(text: string): void;
  render(
    state: GameState,
    dispatch: (a: Action) => boolean,
    prevPrices: Record<string, number>,
    confirm: (message: string, onConfirm: () => void, warnings?: string[], info?: string) => void,
  ): void;
}

const money = (n: number) => n.toFixed(2);

/** Most units of `good` the player can buy right now: min(affordable, free storage), never negative. */
export function maxBuyQty(state: GameState, good: GoodId, supplier: SupplierId = DEFAULT_SUPPLIER): number {
  const free = siloCapacity(state) - siloUsed(state);
  return Math.max(0, Math.min(Math.floor(state.cash / quote(state, good, 1, supplier).unit), free));
}

/** Next amount after a step button (±1, ±10): floors at 1, caps at `max` when max >= 1. */
export function stepAmount(n: number, delta: number, max = 0): number {
  const v = Math.max(1, n + delta);
  return max >= 1 ? Math.min(v, max) : v;
}

/** Clamp typed text to an amount: empty/NaN/non-integer/< 1 -> 1; above `max` -> max (when max >= 1). */
export function parseAmount(raw: string, max = 0): number {
  const t = raw.trim();
  const v = /^\d+$/.test(t) ? Number(t) : 1;
  const n = Math.max(1, v);
  return max >= 1 ? Math.min(n, max) : n;
}

/** Why a buy is impossible right now, or null when at least 1 unit can be bought. */
export function buyBlockedReason(state: GameState, good: GoodId, supplier: SupplierId = DEFAULT_SUPPLIER): string | null {
  if (maxBuyQty(state, good, supplier) >= 1) return null;
  return siloCapacity(state) - siloUsed(state) < 1 ? 'No storage space' : "Can't afford";
}

/** Amount the Max button sets: what a buy can afford and store, but at least 1. */
export function maxAmount(state: GameState, good: GoodId, supplier: SupplierId = DEFAULT_SUPPLIER): number {
  return Math.max(1, maxBuyQty(state, good, supplier));
}

interface Ctx {
  state: GameState;
  dispatch: (a: Action) => boolean;
  prev: Record<string, number>;
  confirm: (message: string, onConfirm: () => void, warnings?: string[], info?: string) => void;
}

/** Market tab; the previous day's prices (for the % change) are tracked by the app. */
export function createMarketPanel(): MarketPanel {
  const el = h('div', { class: 'market' });
  /** Per-row clamped amount, kept across re-renders; absent means 1. */
  const amounts = new Map<GoodId, number>();
  /** Per-row chosen supplier, kept across re-renders; absent means the default. */
  const suppliers = new Map<GoodId, SupplierId>();
  let query: MarketQuery = loadUiState(UI_MARKET_KEY, sanitizeMarketQuery, DEFAULT_MARKET_QUERY);
  const setQuery = (patch: Partial<MarketQuery>) => { query = { ...query, ...patch }; saveUiState(UI_MARKET_KEY, query); draw(); };
  // The toolbar is built once and never replaced by draw(), so the search box keeps focus, text and caret across
  // every re-render (ticks, buys, typing); only the rows below it are rebuilt.
  const search = h('input', {
    class: 'list-search', type: 'search', placeholder: 'Search goods', 'aria-label': 'Search goods',
    'data-testid': 'market-search', value: query.search, autocomplete: 'off',
  });
  search.addEventListener('input', () => setQuery({ search: search.value }));
  const sortSel = h('select', { class: 'list-sort', 'aria-label': 'Sort goods', 'data-testid': 'market-sort' },
    ...SORT_LABELS.map(([v, l]) => h('option', { value: v }, l)));
  sortSel.addEventListener('change', () => setQuery({ sort: sortSel.value as GoodSort }));
  const chipBtns = CHIP_LABELS.map(([id, label]) => {
    const b = h('button', { class: 'chip list-chip', 'data-testid': `market-chip-${id}`, onClick: () => setQuery({ chip: id }) }, label);
    return { id, b };
  });
  const toolbar = h('div', { class: 'list-toolbar', 'data-testid': 'market-toolbar' },
    h('div', { class: 'list-toolrow' }, search, sortSel),
    h('div', { class: 'list-chips', role: 'group', 'aria-label': 'Filter goods' }, ...chipBtns.map((c) => c.b)));
  const body = h('div', { class: 'market-body' });
  el.append(toolbar, body);
  /** Latest render arguments; row closures read this so they never act on stale state. */
  let cur: Ctx;
  /** Updates a row's label text nodes in place (no DOM rebuild), keyed by good. Reset every draw. */
  let syncs = new Map<GoodId, () => void>();

  function draw(): void {
    syncs = new Map();
    const { state, prev: prevPrices } = cur;
    if (search.value !== query.search) search.value = query.search;
    sortSel.value = query.sort;
    for (const c of chipBtns) { c.b.classList.toggle('on', c.id === query.chip); c.b.setAttribute('aria-pressed', String(c.id === query.chip)); }
    const prices = state.markets.local.prices;
    const forecast = techModifiers(state).forecast;
    const btn = (label: string, attrs: Record<string, string | boolean>, onClick: () => void, cls = 'qty') =>
      h('button', { class: cls, ...attrs, onClick }, label);

    const row = (good: GoodId) => {
      const buy = buyPrice(state, good);
      const sell = sellPrice(state, good);
      const prev = prevPrices[good];
      const pct = prev ? ((prices[good] - prev) / prev) * 100 : 0;
      const arrow = pct > 0.05 ? '↑' : pct < -0.05 ? '↓' : '–';
      const name = goodLabel(good);
      const held = () => cur.state.silo[good] ?? 0;
      const sup = () => suppliers.get(good) ?? DEFAULT_SUPPLIER;
      /** Upper clamp for typing/stepping: what can be bought (0 = unbounded). */
      const clampMax = () => maxBuyQty(cur.state, good, sup());
      /** Value the Max button sets. */
      const maxN = () => maxAmount(cur.state, good, sup());
      const input = h('input', {
        class: 'amt-input', type: 'number', inputmode: 'numeric', min: 1, step: 1,
        value: String(Math.max(1, amounts.get(good) ?? 1)),
        'aria-label': `${name} amount`, 'data-testid': `amt-${good}`, 'data-good': good,
      });
      /** Clamped amount from the input's current text. */
      const read = () => parseAmount(input.value, clampMax());
      const buyBtn = h('button', { class: 'qty trade', 'data-testid': `buy-${good}`, onClick: () => {
        const n = read();
        const { state: st, confirm, dispatch } = cur;
        const q = quote(st, good, n, sup());
        confirm(
          `Buy ${n} × ${name} from ${findSupplier(sup())!.name} for ${money(q.total)} — arrives day ${q.arrivesDay} (in ${q.arrivesDay - st.day} ${q.arrivesDay - st.day === 1 ? 'day' : 'days'}). Cash after: ${money(st.cash - q.total)}`,
          () => { amounts.delete(good); dispatch({ type: 'buy', good, qty: n, supplier: sup() }); },
          buyWarnings(st, good), goodInfo(st, good).stats);
      } });
      const sellBtn = h('button', { class: 'qty trade', 'data-testid': `sell-${good}`, onClick: () => {
        const sellN = Math.min(read(), held());
        const ok = cur.dispatch({ type: 'sell', good, qty: sellN });
        if (ok) amounts.delete(good);
      } });
      const nameEl = h('span', { class: 'good-name' });
      const reasonEl = h('span', { class: 'reason', 'data-testid': `reason-${good}`, role: 'status' });
      const sync = () => {
        const { state: st } = cur;
        const n = read();
        const sellN = Math.min(n, held());
        nameEl.textContent = `${name} ×${held()}`;
        const reason = buyBlockedReason(st, good, sup());
        buyBtn.textContent = `Buy ${n} · ${money(quote(st, good, n, sup()).total)}`;
        buyBtn.toggleAttribute('disabled', reason !== null);
        reasonEl.textContent = reason ?? '';
        sellBtn.textContent = `Sell ${sellN || n} · ${money((sellN || n) * sellPrice(st, good))}`;
        sellBtn.toggleAttribute('disabled', held() < 1);
      };
      syncs.set(good, sync);
      const commit = () => { const n = read(); input.value = String(n); amounts.set(good, n); sync(); };
      input.addEventListener('input', () => { amounts.set(good, read()); sync(); });
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { commit(); input.blur(); } });
      /** Set amount from a button: clamp, redraw. */
      const setN = (v: number) => { amounts.set(good, v); draw(); };
      const step = (label: string, d: number) =>
        btn(label, { 'aria-label': `${d > 0 ? 'Add' : 'Subtract'} ${Math.abs(d)} ${name}`, 'data-testid': `step-${good}-${d}` },
          () => setN(stepAmount(read(), d, clampMax())));
      const chg = h('span', { class: `chg ${arrow === '↑' ? 'up' : arrow === '↓' ? 'down' : ''}` }, `${arrow} ${Math.abs(pct).toFixed(1)}%`);
      const warnTag = tradeOnly(good) || needsResearch(state, good)
        ? h('span', { class: 'warn-tag', 'data-testid': `warn-${good}`, title: buyWarnings(state, good).join(' ') },
            tradeOnly(good) ? '⚠ Trade only' : '⚠ Needs research')
        : null;
      const info = goodInfo(state, good);
      const r = h('div', { class: 'good' },
        h('div', { class: 'good-head' },
          nameEl,
          warnTag,
          h('span', null, `Buy ${buy.toFixed(1)}`),
          h('span', null, `Sell ${sell.toFixed(1)}`),
          chg,
          forecast ? h('span', { class: 'fc', title: 'Next-day trend' }, TREND[forecastTrend(state, good)]) : null,
        ),
        h('div', { class: 'good-info', 'data-testid': `info-${good}` },
          h('span', { class: 'good-flavour' }, info.flavour),
          h('span', { class: 'good-stats' }, info.stats)),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Supplier' },
          ...supplierChips(state, good).map((c) =>
            h('button', {
              class: `chip${c.id === sup() ? ' on' : ''}`,
              'aria-pressed': c.id === sup() ? 'true' : 'false',
              'data-testid': `chip-${good}-${c.id}`,
              onClick: () => { suppliers.set(good, c.id); amounts.set(good, parseAmount(input.value, maxBuyQty(cur.state, good, c.id))); draw(); },
            }, h('span', { class: 'chip-name' }, c.name), h('span', null, `${c.price} · ${c.day}`)))),
        h('div', { class: 'good-btns' },
          btn('Min', { 'data-testid': `min-${good}` }, () => setN(1)),
          input,
          btn('Max', { 'data-testid': `max-${good}` }, () => setN(maxN())),
        ),
        h('div', { class: 'good-btns steps' }, step('−10', -10), step('−1', -1), step('+1', 1), step('+10', 10)),
        h('div', { class: 'good-btns' }, buyBtn, sellBtn),
        reasonEl,
      );
      sync();
      return r;
    };

    const transit = state.orders.length === 0
      ? [h('p', { 'data-testid': 'transit-empty' }, 'Nothing on the way')]
      : state.orders.map((o) =>
          h('div', { class: 'transit-row', 'data-testid': 'transit-row' },
            `${o.qty} × ${goodLabel(o.good)} · ${findSupplier(o.supplier)?.name ?? o.supplier} · arrives day ${o.arrivesDay}`));
    const sectionOf = (g: GoodId): GoodSection => (isCrop(g) ? 'produce' : g.startsWith('seed:') ? 'seeds' : 'parts');
    const all: GoodRow[] = GOODS.map((g) => {
      const prev = prevPrices[g];
      return {
        good: g, name: goodLabel(g), section: sectionOf(g),
        pct: prev ? ((prices[g] - prev) / prev) * 100 : 0,
        maxBuy: maxBuyQty(state, g, suppliers.get(g) ?? DEFAULT_SUPPLIER),
      };
    });
    const shown = filterGoods(state, all, query);
    const flat = query.sort !== 'default';
    const content: HTMLElement[] = [];
    if (!shown.length) {
      content.push(h('div', { class: 'list-empty', 'data-testid': 'market-empty' },
        h('p', null, 'No goods match'),
        h('button', { 'data-testid': 'market-clear-filters', onClick: () => { search.value = ''; setQuery({ ...DEFAULT_MARKET_QUERY }); } }, 'Clear filters')));
    } else if (flat) {
      content.push(...sortGoods(state, shown, query).map((r) => row(r.good)));
    } else {
      for (const sec of SECTIONS) {
        const rowsIn = shown.filter((r) => sec.goods.includes(r.good));
        if (!rowsIn.length) continue;
        content.push(h('h3', { 'data-testid': `section-${sec.title.split(' ')[0]!.toLowerCase()}` }, sec.title), ...rowsIn.map((r) => row(r.good)));
      }
    }
    body.replaceChildren(
      h('h3', { 'data-testid': 'section-transit' }, 'In transit'),
      ...transit,
      ...content,
    );
    toolbar.classList.toggle('filtered', !isDefaultMarketQuery(query));
  }

  return {
    el,
    setSearch(text) {
      search.value = text;
      setQuery({ search: text, chip: 'all' });
    },
    render(state, dispatch, prev, confirm) {
      cur = { state, dispatch, prev, confirm };
      const active = document.activeElement;
      const focused = active instanceof HTMLInputElement && body.contains(active) ? active : null;
      const good = focused?.dataset.good as GoodId | undefined;
      const raw = focused?.value ?? '';
      let sel: [number | null, number | null] = [null, null];
      try { sel = [focused?.selectionStart ?? null, focused?.selectionEnd ?? null]; } catch { /* number inputs may refuse */ }
      draw();
      if (good) {
        // Rebuilt everything (fresh prices, transit, forecast); put focus, typed text and caret back.
        const input = body.querySelector<HTMLInputElement>(`input[data-good="${good}"]`);
        if (input) {
          input.value = raw;
          input.focus();
          try { if (sel[0] !== null && sel[1] !== null) input.setSelectionRange(sel[0], sel[1]); } catch { /* number inputs may refuse */ }
          syncs.get(good)?.();
        }
      }
    },
  };
}
