import { config } from '../core/config';
import { buyPrice, forecastTrend, sellPrice } from '../core/market';
import { siloCapacity, siloUsed } from '../core/storage';
import { techModifiers } from '../core/tech';
import { h } from './dom';
import { goodLabel } from './labels';
import type { Action, GameState, GoodId } from '../core/state';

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
export function maxBuyQty(state: GameState, good: GoodId): number {
  const free = siloCapacity(state) - siloUsed(state);
  return Math.max(0, Math.min(Math.floor(state.cash / buyPrice(state, good)), free));
}

/** Next amount after pressing − (-1) or + (+1); never below 1. */
export function stepAmount(n: number, delta: 1 | -1): number {
  return Math.max(1, n + delta);
}

/** Amount the Max button sets: what a buy can afford and store, but at least 1. */
export function maxAmount(state: GameState, good: GoodId): number {
  return Math.max(1, maxBuyQty(state, good));
}

/** Market tab; the previous day's prices (for the % change) are tracked by the app. */
export function createMarketPanel(): MarketPanel {
  const el = h('div', { class: 'market' });
  /** Per-row amount, kept across re-renders; absent means 1. */
  const amounts = new Map<GoodId, number>();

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
      const maxBuy = maxBuyQty(state, good);
      const n = Math.max(1, amounts.get(good) ?? 1);
      const sellN = Math.min(n, held);
      const name = goodLabel(good);
      const maxN = sellOnly ? Math.max(1, held) : maxAmount(state, good);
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
        h('div', { class: 'good-btns' },
          btn('−', { disabled: n <= 1, 'aria-label': 'Less' }, () => setN(stepAmount(n, -1))),
          h('span', { class: 'amt', 'data-testid': `amt-${good}` }, String(n)),
          btn('+', { 'aria-label': 'More' }, () => setN(stepAmount(n, 1))),
          btn('Max', { 'data-testid': `max-${good}` }, () => setN(maxN)),
        ),
        h('div', { class: 'good-btns' },
          sellOnly ? null : btn(`Buy ${n} · ${money(n * buy)}`, { disabled: n > maxBuy, 'data-testid': `buy-${good}` }, () =>
            confirm(`Buy ${n} × ${name} for ${money(n * buy)}? Cash after: ${money(state.cash - n * buy)}`, () =>
              trade({ type: 'buy', good, qty: n, supplier: 'orbital' })), 'qty trade'),
          btn(`Sell ${sellN || n} · ${money((sellN || n) * sell)}`, { disabled: held < 1, 'data-testid': `sell-${good}` }, () =>
            trade({ type: 'sell', good, qty: sellN }), 'qty trade'),
        ),
      );
    };

    el.replaceChildren(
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
