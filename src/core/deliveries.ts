import type { GameEvent, GameState } from './state';

/**
 * Lands every order due by `state.day` in the silo (even above capacity), removes it,
 * and emits one `delivery` event per order in order-id sequence.
 */
export function deliverOrders(state: GameState): { state: GameState; events: GameEvent[] } {
  const due = state.orders.filter((o) => o.arrivesDay <= state.day);
  if (due.length === 0) return { state, events: [] };
  const silo = { ...state.silo };
  for (const o of due) silo[o.good] = (silo[o.good] ?? 0) + o.qty;
  const events: GameEvent[] = due.map((o) => ({ kind: 'delivery', good: o.good, qty: o.qty, supplier: o.supplier }));
  return { state: { ...state, silo, orders: state.orders.filter((o) => o.arrivesDay > state.day) }, events };
}
