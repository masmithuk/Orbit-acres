import { config } from '../core/config';
import { quote } from '../core/market';
import type { GameState, GoodId, SupplierId } from '../core/state';

export const DEFAULT_SUPPLIER: SupplierId = 'orbital';

export interface SupplierChip {
  id: SupplierId;
  name: string;
  /** Unit price, 1 decimal place. */
  price: string;
  /** Arrival day label, e.g. "day 4". */
  day: string;
}

/** Display data for the supplier picker of one buyable good. */
export function supplierChips(state: GameState, good: GoodId): SupplierChip[] {
  return config.suppliers.map((s) => {
    const q = quote(state, good, 1, s.id);
    return { id: s.id, name: s.name, price: q.unit.toFixed(1), day: `day ${q.arrivesDay}` };
  });
}
