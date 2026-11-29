import { config } from '../core/config';
import { sellPrice } from '../core/market';
import { heldUnits, houseCapacity, perSiloCapacity, siloCapacity, siloCount } from '../core/storage';
import { h } from './dom';
import { goodLabel } from './labels';
import type { CropId, GameState, GoodId } from '../core/state';

export type StorageGroupTitle = 'Seeds' | 'Parts' | 'Produce';
export interface StorageRow {
  good: GoodId;
  label: string;
  qty: number;
  /** Produce only: spoilage in percent per day. */
  spoilPct?: number;
  /** Produce only: cash from selling the whole lot at the current sell price. */
  sellTotal?: number;
}
export interface StorageSummary {
  groups: { title: StorageGroupTitle; rows: StorageRow[] }[];
  transit: { good: GoodId; label: string; qty: number; arrivesDay: number }[];
  /** Silo part of capacity (0 when no silo stands), farmhouse part, and their sum. */
  silo: number;
  /** Standing silos and the capacity of each. */
  silos: number;
  perSilo: number;
  house: number;
  cap: number;
  held: number;
  inTransit: number;
  used: number;
  free: number;
  /** Nothing physically held. */
  empty: boolean;
}

const isCrop = (g: string): g is CropId => Object.hasOwn(config.crops, g);
const GROUPS: StorageGroupTitle[] = ['Seeds', 'Parts', 'Produce'];
const groupOf = (g: GoodId): StorageGroupTitle => (isCrop(g) ? 'Produce' : g.startsWith('seed:') ? 'Seeds' : 'Parts');
const plain = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, '');

/** Plain good name without the leading emoji (used to pre-fill the Market search). */
export const plainName = (good: GoodId): string => plain(goodLabel(good));

/** Pure view-model of the silo + farmhouse contents. */
export function storageSummary(state: GameState): StorageSummary {
  const held = (Object.keys(state.silo) as GoodId[]).filter((g) => (state.silo[g] ?? 0) > 0);
  const groups = GROUPS.map((title) => ({
    title,
    rows: held
      .filter((g) => groupOf(g) === title)
      .map((good): StorageRow => {
        const qty = state.silo[good] ?? 0;
        const row: StorageRow = { good, label: goodLabel(good), qty };
        if (isCrop(good)) {
          row.spoilPct = Math.round(config.crops[good].spoilPerDay * 100);
          row.sellTotal = qty * sellPrice(state, good);
        }
        return row;
      })
      .sort((a, b) => plain(a.label).localeCompare(plain(b.label))),
  })).filter((g) => g.rows.length > 0);
  const cap = siloCapacity(state);
  const house = houseCapacity(state);
  const silo = cap - house;
  const heldN = heldUnits(state.silo);
  const inTransit = state.orders.reduce((n, o) => n + o.qty, 0);
  const used = heldN + inTransit;
  return {
    groups,
    transit: state.orders.map((o) => ({ good: o.good, label: goodLabel(o.good), qty: o.qty, arrivesDay: o.arrivesDay })),
    silo,
    silos: siloCount(state),
    perSilo: perSiloCapacity(state),
    house,
    cap,
    held: heldN,
    inTransit,
    used,
    free: cap - used,
    empty: heldN === 0,
  };
}

export const capacityLine = (s: StorageSummary): string =>
  `${s.silos ? `Silos ${s.silos} × ${s.perSilo}` : 'No silo'} + House ${s.house} = ${s.cap} · used ${s.used} (held ${s.held} + in transit ${s.inTransit}) · free ${s.free}`;

export interface StorageHandlers {
  onSellAll: (good: GoodId, qty: number) => void;
  onMarket: (good: GoodId) => void;
}

/** Storage contents view: held goods by group, in-transit orders, capacity footer. */
export function renderStorageView(state: GameState, handlers: StorageHandlers): HTMLElement {
  const s = storageSummary(state);
  const rowEl = (r: StorageRow) =>
    h('div', { class: 'storage-row', 'data-testid': 'storage-row', 'data-good': r.good },
      h('span', { class: 'st-name' }, `${r.label} ×${r.qty}`, r.spoilPct !== undefined ? h('span', { class: 'st-spoil' }, ` · spoils ${r.spoilPct}%/day`) : null),
      r.sellTotal !== undefined
        ? h('button', { class: 'qty trade', 'data-testid': `storage-sell-${r.good}`, onClick: () => handlers.onSellAll(r.good, r.qty) }, `Sell all · ${r.sellTotal.toFixed(2)}`)
        : h('button', { class: 'qty st-link', 'data-testid': `storage-market-${r.good}`, onClick: () => handlers.onMarket(r.good) }, 'Market'));
  return h('div', { class: 'storage-view', 'data-testid': 'storage-view' },
    ...(s.empty ? [h('p', { 'data-testid': 'storage-empty' }, 'Storage is empty.')] : s.groups.flatMap((g) => [h('h4', null, g.title), ...g.rows.map(rowEl)])),
    ...(s.transit.length
      ? [h('h4', null, 'In transit (reserved)'),
         ...s.transit.map((t) => h('div', { class: 'storage-transit', 'data-testid': 'storage-transit' }, `${t.label} ×${t.qty} · arrives day ${t.arrivesDay}`))]
      : []),
    h('p', { class: 'storage-cap', 'data-testid': 'storage-cap' }, capacityLine(s)));
}
