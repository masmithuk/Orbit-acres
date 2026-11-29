import { config, type TechBranch } from '../core/config';
import { hasTech } from '../core/tech';
import type { GameState, GoodId } from '../core/state';

/** Pure search/filter/sort for the Market and Tech lists. Rows come in default order; sorts are stable. */

const str = (v: unknown, dflt: string) => (typeof v === 'string' ? v : dflt);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], dflt: T): T => (allowed as readonly unknown[]).includes(v) ? (v as T) : dflt;
const needle = (s: string) => s.trim().toLowerCase();
/** Sort key without the leading emoji/symbols. */
const plain = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase();
const byName = (a: string, b: string) => plain(a).localeCompare(plain(b));

// ---- Market ----------------------------------------------------------------------------------

export type GoodSection = 'seeds' | 'parts' | 'produce';
export interface GoodRow {
  good: GoodId;
  /** Display label (as shown in the row). */
  name: string;
  section: GoodSection;
  /** Day-over-day price change in percent. */
  pct: number;
  /** Most units buyable from the row's chosen supplier right now. */
  maxBuy: number;
}

export const GOOD_CHIPS = ['all', 'seeds', 'parts', 'produce', 'held', 'affordable'] as const;
export const GOOD_SORTS = ['default', 'name', 'priceAsc', 'priceDesc', 'rise', 'fall', 'held'] as const;
export type GoodChip = (typeof GOOD_CHIPS)[number];
export type GoodSort = (typeof GOOD_SORTS)[number];
export interface MarketQuery { search: string; chip: GoodChip; sort: GoodSort }
export const DEFAULT_MARKET_QUERY: MarketQuery = { search: '', chip: 'all', sort: 'default' };

const heldOf = (s: GameState, g: GoodId) => s.silo[g] ?? 0;

export function filterGoods(state: GameState, rows: GoodRow[], q: MarketQuery): GoodRow[] {
  const n = needle(q.search);
  return rows.filter((r) => {
    if (n && !`${r.name} ${config.display.goodFlavour[r.good] ?? ''}`.toLowerCase().includes(n)) return false;
    switch (q.chip) {
      case 'seeds': case 'parts': case 'produce': return r.section === q.chip;
      case 'held': return heldOf(state, r.good) >= 1;
      case 'affordable': return r.maxBuy >= 1;
      default: return true;
    }
  });
}

export function sortGoods(state: GameState, rows: GoodRow[], q: MarketQuery): GoodRow[] {
  const price = (r: GoodRow) => state.markets.local.prices[r.good];
  const cmp: Record<GoodSort, ((a: GoodRow, b: GoodRow) => number) | null> = {
    default: null,
    name: (a, b) => byName(a.name, b.name),
    priceAsc: (a, b) => price(a) - price(b),
    priceDesc: (a, b) => price(b) - price(a),
    rise: (a, b) => b.pct - a.pct,
    fall: (a, b) => a.pct - b.pct,
    held: (a, b) => heldOf(state, b.good) - heldOf(state, a.good),
  };
  const f = cmp[q.sort];
  return f ? [...rows].sort(f) : [...rows]; // Array.prototype.sort is stable: ties keep default order
}

export const isDefaultMarketQuery = (q: MarketQuery) => q.search === '' && q.chip === 'all' && q.sort === 'default';

export function sanitizeMarketQuery(raw: unknown): MarketQuery {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { search: str(r.search, ''), chip: oneOf(r.chip, GOOD_CHIPS, 'all'), sort: oneOf(r.sort, GOOD_SORTS, 'default') };
}

// ---- Tech ------------------------------------------------------------------------------------

export const TECH_BRANCHES: TechBranch[] = ['farming', 'defence', 'trade'];
export interface TechRow { id: string; name: string; desc: string; cost: number; branch: TechBranch }
export type TechStatus = 'owned' | 'available' | 'locked';

export const TECH_STATUS_CHIPS = ['all', 'available', 'affordable', 'owned', 'locked'] as const;
export const TECH_SORTS = ['default', 'costAsc', 'costDesc', 'name'] as const;
export type TechStatusChip = (typeof TECH_STATUS_CHIPS)[number];
export type TechSort = (typeof TECH_SORTS)[number];
export interface TechQuery { search: string; status: TechStatusChip; branches: Record<TechBranch, boolean>; sort: TechSort }
export const DEFAULT_TECH_QUERY: TechQuery = {
  search: '', status: 'all', branches: { farming: true, defence: true, trade: true }, sort: 'default',
};

/** Every tech node in branch tree order (farming, defence, trade; config order inside a branch). */
export function techRows(): TechRow[] {
  return TECH_BRANCHES.flatMap((b) =>
    Object.entries(config.tech).filter(([, n]) => n.branch === b).map(([id, n]) => ({ id, name: n.name, desc: n.desc, cost: n.cost, branch: b })));
}

export function techStatus(state: GameState, id: string): TechStatus {
  if (hasTech(state, id)) return 'owned';
  return (config.tech[id]?.requires ?? []).every((r) => hasTech(state, r)) ? 'available' : 'locked';
}

export function filterTech(state: GameState, rows: TechRow[], q: TechQuery): TechRow[] {
  const n = needle(q.search);
  return rows.filter((r) => {
    if (!q.branches[r.branch]) return false;
    if (n && !`${r.name} ${r.desc}`.toLowerCase().includes(n)) return false;
    const st = techStatus(state, r.id);
    switch (q.status) {
      case 'available': return st === 'available';
      case 'affordable': return st === 'available' && state.cash >= r.cost;
      case 'owned': return st === 'owned';
      case 'locked': return st === 'locked';
      default: return true;
    }
  });
}

/** The ticket button has no tech node: it shows only where it would match the query (trade on, status All/Available/Affordable, search empty or "ticket"). */
export function showTicket(q: TechQuery): boolean {
  const n = needle(q.search);
  return q.branches.trade && q.status !== 'owned' && q.status !== 'locked' && (n === '' || 'ticket'.includes(n) || n.includes('ticket'));
}

export function sortTech(_state: GameState, rows: TechRow[], q: TechQuery): TechRow[] {
  const cmp: Record<TechSort, ((a: TechRow, b: TechRow) => number) | null> = {
    default: null,
    costAsc: (a, b) => a.cost - b.cost,
    costDesc: (a, b) => b.cost - a.cost,
    name: (a, b) => byName(a.name, b.name),
  };
  const f = cmp[q.sort];
  return f ? [...rows].sort(f) : [...rows];
}

export const isDefaultTechQuery = (q: TechQuery) =>
  q.search === '' && q.status === 'all' && q.sort === 'default' && TECH_BRANCHES.every((b) => q.branches[b]);

export function sanitizeTechQuery(raw: unknown): TechQuery {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const b = (r.branches && typeof r.branches === 'object' ? r.branches : {}) as Record<string, unknown>;
  return {
    search: str(r.search, ''),
    status: oneOf(r.status, TECH_STATUS_CHIPS, 'all'),
    branches: { farming: b.farming !== false, defence: b.defence !== false, trade: b.trade !== false },
    sort: oneOf(r.sort, TECH_SORTS, 'default'),
  };
}
