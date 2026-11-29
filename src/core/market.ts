import { config } from './config';
import { addLog } from './farm';
import { nextFloat, pick } from './rng';
import { ERR_SILO_FULL, siloCapacity, siloUsed } from './storage';
import { techModifiers } from './tech';
import type { Action, GameEvent, GameState, GoodId, MarketId, Result, SupplierId } from './state';

const fail = (error: string): Result => ({ ok: false, error });
const money = (n: number) => n.toFixed(2);

export function buyPrice(state: GameState, good: GoodId, marketId: MarketId = 'local'): number {
  return state.markets[marketId].prices[good] * (1 + config.market.spread * techModifiers(state).spreadMult / 2);
}

/** The configured supplier with this id, if any. */
export function findSupplier(id: SupplierId) {
  return config.suppliers.find((s) => s.id === id);
}

/** Price, total and arrival day for ordering `qty` of `good` from `supplier`. Unrounded. */
export function quote(
  state: GameState,
  good: GoodId,
  qty: number,
  supplier: SupplierId,
): { unit: number; total: number; arrivesDay: number } {
  const sup = findSupplier(supplier);
  if (!sup) throw new Error(`Unknown supplier: ${supplier}`);
  const unit = buyPrice(state, good) * sup.priceMult;
  return { unit, total: unit * qty, arrivesDay: state.day + sup.days };
}

export function sellPrice(state: GameState, good: GoodId, marketId: MarketId = 'local'): number {
  return state.markets[marketId].prices[good] * (1 - (config.market.spread * techModifiers(state).spreadMult) / 2);
}

/**
 * One day of price movement for the local market. Prices store the shock-adjusted value,
 * so active shocks are unapplied first, the underlying price evolves, then live shocks
 * are reapplied. Threads the RNG through `state.rng`.
 */
export function stepMarket(state: GameState): { state: GameState; events: GameEvent[] } {
  const m = config.market;
  const market = state.markets.local;
  const events: GameEvent[] = [];
  let rng = state.rng;

  // Age existing shocks; prices currently include all of them.
  const aged = market.shocks.map((s) => ({ ...s, daysLeft: s.daysLeft - 1 }));
  const live = aged.filter((s) => s.daysLeft > 0);

  // Possibly start a new shock.
  const [roll, r1] = nextFloat(rng);
  rng = r1;
  if (roll < m.shockChancePerDay) {
    const [def, r2] = pick(rng, m.shocks);
    rng = r2;
    // A new shock replaces any live one on the same good so multipliers never stack.
    const kept = live.filter((s) => s.good !== def.good);
    live.length = 0;
    live.push(...kept, { good: def.good, mult: def.mult, daysLeft: def.days });
    events.push({ kind: 'marketShock', good: def.good, mult: def.mult, text: def.text });
  }

  const goods = Object.keys(market.prices) as GoodId[];
  const prices = { ...market.prices };
  for (const good of goods) {
    const base = m.basePrices[good];
    let p = market.prices[good];
    for (const s of market.shocks) if (s.good === good) p /= s.mult;
    const [v, r] = nextFloat(rng);
    rng = r;
    p += m.meanRevert * (base - p) + m.volatility * base * (v * 2 - 1);
    p = Math.max(p, m.minPriceFrac * base);
    for (const s of live) if (s.good === good) p *= s.mult;
    p = Math.min(Math.max(p, m.minPriceFrac * base), m.maxPriceFrac * base);
    prices[good] = p;
  }

  const next: GameState = {
    ...state,
    rng,
    markets: { ...state.markets, local: { prices, shocks: live } },
  };
  return { state: next, events };
}

function validQty(qty: number): boolean {
  return Number.isInteger(qty) && qty > 0;
}

export function buy(state: GameState, a: Extract<Action, { type: 'buy' }>): Result {
  if (!Object.hasOwn(config.market.basePrices, a.good)) return fail('Unknown good');
  if (!validQty(a.qty)) return fail('Invalid quantity');
  if (Object.hasOwn(config.crops, a.good)) return fail('Not for sale');
  const sup = findSupplier(a.supplier);
  if (!sup) return fail('Unknown supplier');
  const { total: cost, arrivesDay } = quote(state, a.good, a.qty, a.supplier);
  if (state.cash < cost) return fail('Not enough cash');
  if (siloUsed(state) + a.qty > siloCapacity(state)) return fail(ERR_SILO_FULL);
  const next: GameState = {
    ...state,
    cash: state.cash - cost,
    orders: [...state.orders, { id: state.nextOrderId, good: a.good, qty: a.qty, supplier: a.supplier, arrivesDay, paid: cost }],
    nextOrderId: state.nextOrderId + 1,
  };
  return { ok: true, state: addLog(next, `Ordered ${a.qty} ${a.good} from ${sup.name} for ${money(cost)}; arrives day ${arrivesDay}.`) };
}

export function sell(state: GameState, a: Extract<Action, { type: 'sell' }>): Result {
  if (!Object.hasOwn(config.market.basePrices, a.good)) return fail('Unknown good');
  if (!validQty(a.qty)) return fail('Invalid quantity');
  const have = state.silo[a.good] ?? 0;
  if (have < a.qty) return fail('Not enough stock');
  const income = a.qty * sellPrice(state, a.good);
  const next: GameState = {
    ...state,
    cash: state.cash + income,
    silo: { ...state.silo, [a.good]: have - a.qty },
  };
  return { ok: true, state: addLog(next, `Sold ${a.qty} ${a.good} for ${money(income)}.`) };
}

/** Next-day price direction for a good, from a dry run of stepMarket. Pure. */
export function forecastTrend(state: GameState, good: GoodId): 'up' | 'down' | 'flat' {
  const now = state.markets.local.prices[good];
  const next = stepMarket(state).state.markets.local.prices[good];
  if (Math.abs(next - now) < config.techEffects.forecastFlatFrac * now) return 'flat';
  return next > now ? 'up' : 'down';
}
