import { config } from '../core/config';
import { buyPrice, forecastTrend, sellPrice } from '../core/market';
import { siloCapacity, siloUsed } from '../core/storage';
import { techModifiers } from '../core/tech';
import { h } from './dom';
import { goodLabel } from './labels';
import type { Action, GameState, GoodId } from '../core/state';

const GOODS = Object.keys(config.market.basePrices) as GoodId[];
const TREND = { up: '▲', down: '▼', flat: '▬' } as const;

export interface MarketPanel {
  el: HTMLElement;
  render(state: GameState, dispatch: (a: Action) => void): void;
}

/** Tracks the previous day's prices in UI memory to show the last change. */
export function createMarketPanel(): MarketPanel {
  const el = h('div', { class: 'market' });
  let lastDay: number | null = null;
  let lastPrices: Record<string, number> = {};
  let prevPrices: Record<string, number> = {};

  return {
    el,
    render(state, dispatch) {
      const prices = state.markets.local.prices;
      if (lastDay !== null && state.day !== lastDay) prevPrices = lastPrices;
      if (state.day !== lastDay) {
        lastDay = state.day;
        lastPrices = { ...prices };
      }
      const forecast = techModifiers(state).forecast;
      const space = siloCapacity(state) - siloUsed(state);
      const qtyBtn = (label: string, action: Action | null) =>
        h('button', { class: 'qty', disabled: action === null, onClick: () => action && dispatch(action) }, label);

      el.replaceChildren(
        ...GOODS.map((good) => {
          const buy = buyPrice(state, good);
          const sell = sellPrice(state, good);
          const held = state.silo[good] ?? 0;
          const prev = prevPrices[good];
          const pct = prev ? ((prices[good] - prev) / prev) * 100 : 0;
          const arrow = pct > 0.05 ? '↑' : pct < -0.05 ? '↓' : '–';
          const maxBuy = Math.max(0, Math.min(Math.floor(state.cash / buy), space));
          const buyBtn = (n: number, label: string) =>
            qtyBtn(label, n >= 1 && n <= maxBuy ? { type: 'buy', good, qty: n } : null);
          const sellBtn = (n: number, label: string) =>
            qtyBtn(label, n >= 1 && n <= held ? { type: 'sell', good, qty: n } : null);
          return h('div', { class: 'good' },
            h('div', { class: 'good-head' },
              h('span', { class: 'good-name' }, `${goodLabel(good)} ×${held}`),
              h('span', null, `Buy ${buy.toFixed(1)}`),
              h('span', null, `Sell ${sell.toFixed(1)}`),
              h('span', { class: `chg ${arrow === '↑' ? 'up' : arrow === '↓' ? 'down' : ''}` }, `${arrow} ${Math.abs(pct).toFixed(1)}%`),
              forecast ? h('span', { class: 'fc', title: 'Next-day trend' }, TREND[forecastTrend(state, good)]) : null,
            ),
            h('div', { class: 'good-btns' },
              h('span', null, 'Buy'), buyBtn(1, '×1'), buyBtn(5, '×5'), buyBtn(maxBuy, `Max ${maxBuy}`),
              h('span', null, 'Sell'), sellBtn(1, '×1'), sellBtn(5, '×5'), sellBtn(held, `All ${held}`),
            ),
          );
        }),
      );
    },
  };
}
