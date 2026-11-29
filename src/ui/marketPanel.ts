import { config } from '../core/config';
import { buyPrice, findSupplier, forecastTrend, quote, sellPrice } from '../core/market';
import { siloCapacity, siloUsed } from '../core/storage';
import { techModifiers } from '../core/tech';
import { h } from './dom';
import { goodLabel } from './labels';
import { DEFAULT_SUPPLIER, supplierChips } from './supplierChips';
import type { Action, GameState, GoodId, SupplierId } from '../core/state';

const GOODS = Object.keys(config.market.basePrices) as GoodId[];
const isCrop = (g: GoodId) => Object.hasOwn(config.crops, g);
/** Market sections; crops are sell-only produce, everything else is buyable. */
const SECTIONS: { title: string; sellOnly: boolean; goods: GoodId[] }[] = [
  { title: 'Seeds', sellOnly: false, goods: GOODS.filter((g) => g.startsWith('seed:')) },
  { title: 'Parts', sellOnly: false, goods: GOODS.filter((g) => !g.startsWith('seed:') && !isCrop(g)) },
  { title: 'Produce (sell)', sellOnly: true, goods: GOODS.filter(isCrop) },
];
const TREND = { up: '▲', down: '▼', flat: '▬' } as const;

export interface MarketPanel {
  el: HTMLElement;
  render(
    state: GameState,
    dispatch: (a: Action) => boolean,
    prevPrices: Record<string, number>,
    confirm: (message: string, onConfirm: () => void) => void,
  ): void;
}

const money = (n: number) => n.toFixed(2);

/** Most units of `good` the player can buy right now: min(affordable, free storage), never negative. */
export function maxBuyQty(state: GameState, good: GoodId, supplier: SupplierId = DEFAULT_SUPPLIER): number {
  const free = siloCapacity(state) - siloUsed(state);
  return Math.max(0, Math.min(Math.floor(state.cash / quote(state, good, 1, supplier).unit), free));
}

/** Next amount after pressing − (-1) or + (+1); never below 1. */
export function stepAmount(n: number, delta: 1 | -1): number {
  return Math.max(1, n + delta);
}

/** Amount the Max button sets: what a buy can afford and store, but at least 1. */
export function maxAmount(state: GameState, good: GoodId, supplier: SupplierId = DEFAULT_SUPPLIER): number {
  return Math.max(1, maxBuyQty(state, good, supplier));
}

/** Market tab; the previous day's prices (for the % change) are tracked by the app. */
export function createMarketPanel(): MarketPanel {
  const el = h('div', { class: 'market' });
  /** Per-row amount, kept across re-renders; absent means 1. */
  const amounts = new Map<GoodId, number>();
  /** Per-row chosen supplier, kept across re-renders; absent means the default. */
  const suppliers = new Map<GoodId, SupplierId>();

  function draw(
    state: GameState,
    dispatch: (a: Action) => boolean,
    prevPrices: Record<string, number>,
    confirm: (message: string, onConfirm: () => void) => void,
  ): void {
    const prices = state.markets.local.prices;
    const forecast = techModifiers(state).forecast;
    const btn = (label: string, attrs: Record<string, string | boolean>, onClick: () => void, cls = 'qty') =>
      h('button', { class: cls, ...attrs, onClick }, label);

    const row = (good: GoodId, sellOnly: boolean) => {
      const buy = buyPrice(state, good);
      const sell = sellPrice(state, good);
      const held = state.silo[good] ?? 0;
      const prev = prevPrices[good];
      const pct = prev ? ((prices[good] - prev) / prev) * 100 : 0;
      const arrow = pct > 0.05 ? '↑' : pct < -0.05 ? '↓' : '–';
      const sup = suppliers.get(good) ?? DEFAULT_SUPPLIER;
      const maxBuy = maxBuyQty(state, good, sup);
      const n = Math.max(1, amounts.get(good) ?? 1);
      const q = sellOnly ? null : quote(state, good, n, sup);
      const sellN = Math.min(n, held);
      const name = goodLabel(good);
      const maxN = sellOnly ? Math.max(1, held) : maxAmount(state, good, sup);
      const setN = (v: number) => { amounts.set(good, v); draw(state, dispatch, prevPrices, confirm); };
      const trade = (action: Action) => {
        amounts.delete(good);
        if (!dispatch(action)) amounts.set(good, n);
      };
      return h('div', { class: 'good' },
        h('div', { class: 'good-head' },
          h('span', { class: 'good-name' }, `${name} ×${held}`),
          sellOnly ? null : h('span', null, `Buy ${buy.toFixed(1)}`),
          h('span', null, `Sell ${sell.toFixed(1)}`),
          h('span', { class: `chg ${arrow === '↑' ? 'up' : arrow === '↓' ? 'down' : ''}` }, `${arrow} ${Math.abs(pct).toFixed(1)}%`),
          forecast ? h('span', { class: 'fc', title: 'Next-day trend' }, TREND[forecastTrend(state, good)]) : null,
        ),
        sellOnly ? null : h('div', { class: 'chips', role: 'group', 'aria-label': 'Supplier' },
          ...supplierChips(state, good).map((c) =>
            h('button', {
              class: `chip${c.id === sup ? ' on' : ''}`,
              'aria-pressed': c.id === sup ? 'true' : 'false',
              'data-testid': `chip-${good}-${c.id}`,
              onClick: () => { suppliers.set(good, c.id); draw(state, dispatch, prevPrices, confirm); },
            }, h('span', { class: 'chip-name' }, c.name), h('span', null, `${c.price} · ${c.day}`)))),
        h('div', { class: 'good-btns' },
          btn('−', { disabled: n <= 1, 'aria-label': 'Less' }, () => setN(stepAmount(n, -1))),
          h('span', { class: 'amt', 'data-testid': `amt-${good}` }, String(n)),
          btn('+', { 'aria-label': 'More' }, () => setN(stepAmount(n, 1))),
          btn('Max', { 'data-testid': `max-${good}` }, () => setN(maxN)),
        ),
        h('div', { class: 'good-btns' },
          q === null ? null : btn(`Buy ${n} · ${money(q.total)}`, { disabled: n > maxBuy, 'data-testid': `buy-${good}` }, () =>
            confirm(
              `Buy ${n} × ${name} from ${findSupplier(sup)!.name} for ${money(q.total)} — arrives day ${q.arrivesDay} (in ${q.arrivesDay - state.day} ${q.arrivesDay - state.day === 1 ? 'day' : 'days'}). Cash after: ${money(state.cash - q.total)}`,
              () => trade({ type: 'buy', good, qty: n, supplier: sup })), 'qty trade'),
          btn(`Sell ${sellN || n} · ${money((sellN || n) * sell)}`, { disabled: held < 1, 'data-testid': `sell-${good}` }, () =>
            trade({ type: 'sell', good, qty: sellN }), 'qty trade'),
        ),
      );
    };

    const transit = state.orders.length === 0
      ? [h('p', { 'data-testid': 'transit-empty' }, 'Nothing on the way')]
      : state.orders.map((o) =>
          h('div', { class: 'transit-row', 'data-testid': 'transit-row' },
            `${o.qty} × ${goodLabel(o.good)} · ${findSupplier(o.supplier)?.name ?? o.supplier} · arrives day ${o.arrivesDay}`));
    el.replaceChildren(
      h('h3', { 'data-testid': 'section-transit' }, 'In transit'),
      ...transit,
      ...SECTIONS.flatMap((sec) => [
        h('h3', { 'data-testid': `section-${sec.title.split(' ')[0]!.toLowerCase()}` }, sec.title),
        ...sec.goods.map((g) => row(g, sec.sellOnly)),
      ]),
    );
  }

  return {
    el,
    render(state, dispatch, prevPrices, confirm) {
      draw(state, dispatch, prevPrices, confirm);
    },
  };
}
