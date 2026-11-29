import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { config } from '../../src/core/config';
import {
  DEFAULT_MARKET_QUERY, DEFAULT_TECH_QUERY, filterGoods, filterTech, sanitizeMarketQuery, sanitizeTechQuery,
  sortGoods, sortTech, showTicket, techRows, techStatus, type GoodRow, type MarketQuery, type TechQuery,
} from '../../src/ui/listQuery';
import type { GameState, GoodId } from '../../src/core/state';

const mq = (p: Partial<MarketQuery>): MarketQuery => ({ ...DEFAULT_MARKET_QUERY, ...p });
const tq = (p: Partial<TechQuery>): TechQuery => ({ ...DEFAULT_TECH_QUERY, ...p, branches: { ...DEFAULT_TECH_QUERY.branches, ...p.branches } });

const rows: GoodRow[] = [
  { good: 'seed:spudroot', name: '🌱 Spudroot seed', section: 'seeds', pct: 1, maxBuy: 5 },
  { good: 'turretKit', name: '🔫 Turret kit', section: 'parts', pct: -2, maxBuy: 0 },
  { good: 'fencePart', name: '🧱 Fence part', section: 'parts', pct: 1, maxBuy: 3 },
  { good: 'spudroot', name: '🥔 Spudroot', section: 'produce', pct: 4, maxBuy: 9 },
];
const withPrices = (silo: GameState['silo'], prices: Partial<Record<GoodId, number>>): GameState => {
  const s = newGame(1);
  return { ...s, silo, markets: { ...s.markets, local: { ...s.markets.local, prices: { ...s.markets.local.prices, ...prices } } } };
};
const goods = (r: GoodRow[]) => r.map((x) => x.good);

describe('filterGoods', () => {
  const s = withPrices({ turretKit: 2, spudroot: 1 }, {});
  it('search is case-insensitive on display name', () => {
    expect(goods(filterGoods(s, rows, mq({ search: 'SPUD' })))).toEqual(['seed:spudroot', 'spudroot']);
    expect(goods(filterGoods(s, rows, mq({ search: ' kit ' })))).toEqual(['turretKit']);
    expect(filterGoods(s, rows, mq({ search: 'zzz' }))).toEqual([]);
  });
  it('section chips', () => {
    expect(goods(filterGoods(s, rows, mq({ chip: 'seeds' })))).toEqual(['seed:spudroot']);
    expect(goods(filterGoods(s, rows, mq({ chip: 'parts' })))).toEqual(['turretKit', 'fencePart']);
    expect(goods(filterGoods(s, rows, mq({ chip: 'produce' })))).toEqual(['spudroot']);
  });
  it('held chip: units held >= 1', () => {
    expect(goods(filterGoods(s, rows, mq({ chip: 'held' })))).toEqual(['turretKit', 'spudroot']);
  });
  it('affordable chip: buyable with maxBuy >= 1, produce included', () => {
    expect(goods(filterGoods(s, rows, mq({ chip: 'affordable' })))).toEqual(['seed:spudroot', 'fencePart', 'spudroot']);
  });
  it('search also matches flavour text', () => {
    expect(goods(filterGoods(s, rows, mq({ search: 'aliens hate' })))).toEqual(['turretKit']);
    expect(goods(filterGoods(s, rows, mq({ search: 'TASTES OF NOTHING' })))).toEqual(['spudroot']);
  });
  it('search and chip combine', () => {
    expect(goods(filterGoods(s, rows, mq({ search: 'spud', chip: 'held' })))).toEqual(['spudroot']);
  });
});

describe('sortGoods', () => {
  const s = withPrices({ turretKit: 2, fencePart: 2, spudroot: 7 }, { 'seed:spudroot': 5, turretKit: 30, fencePart: 5, spudroot: 12 });
  it('default keeps input order', () => expect(goods(sortGoods(s, rows, mq({})))).toEqual(goods(rows)));
  it('name A-Z ignores the emoji prefix', () =>
    expect(goods(sortGoods(s, rows, mq({ sort: 'name' })))).toEqual(['fencePart', 'spudroot', 'seed:spudroot', 'turretKit']));
  it('price asc/desc, ties stable in default order', () => {
    expect(goods(sortGoods(s, rows, mq({ sort: 'priceAsc' })))).toEqual(['seed:spudroot', 'fencePart', 'spudroot', 'turretKit']);
    expect(goods(sortGoods(s, rows, mq({ sort: 'priceDesc' })))).toEqual(['turretKit', 'spudroot', 'seed:spudroot', 'fencePart']);
  });
  it('biggest rise / fall by pct, ties stable', () => {
    expect(goods(sortGoods(s, rows, mq({ sort: 'rise' })))).toEqual(['spudroot', 'seed:spudroot', 'fencePart', 'turretKit']);
    expect(goods(sortGoods(s, rows, mq({ sort: 'fall' })))).toEqual(['turretKit', 'seed:spudroot', 'fencePart', 'spudroot']);
  });
  it('most held, ties stable', () =>
    expect(goods(sortGoods(s, rows, mq({ sort: 'held' })))).toEqual(['spudroot', 'turretKit', 'fencePart', 'seed:spudroot']));
  it('does not mutate its input', () => {
    const copy = [...rows];
    sortGoods(s, rows, mq({ sort: 'name' }));
    expect(rows).toEqual(copy);
  });
});

describe('tech queries', () => {
  const all = techRows();
  const ids = (r: { id: string }[]) => r.map((x) => x.id);
  const base = newGame(1);
  const cash = (c: number, owned: string[] = []): GameState => ({ ...base, cash: c, tech: owned as GameState['tech'] });

  it('techRows covers every node in branch tree order', () => {
    expect(all).toHaveLength(Object.keys(config.tech).length);
    expect(all.map((r) => r.branch)).toEqual([...all.map((r) => r.branch)].sort((a, b) => ['farming', 'defence', 'trade'].indexOf(a) - ['farming', 'defence', 'trade'].indexOf(b)));
  });
  it('techStatus', () => {
    const s = cash(0, ['betterSeeds']);
    expect(techStatus(s, 'betterSeeds')).toBe('owned');
    expect(techStatus(s, 'irrigation')).toBe('available');
    expect(techStatus(s, 'exoticCrops')).toBe('locked');
  });
  it('search matches name and desc, case-insensitively', () => {
    expect(ids(filterTech(base, all, tq({ search: 'VOIDMELON' })))).toEqual(['exoticCrops']);
    expect(ids(filterTech(base, all, tq({ search: 'drone' })))).toEqual(['drones']);
  });
  it('status chips', () => {
    const s = cash(200, ['betterSeeds']);
    expect(ids(filterTech(s, all, tq({ status: 'owned' })))).toEqual(['betterSeeds']);
    expect(ids(filterTech(s, all, tq({ status: 'available' })))).toEqual(['irrigation', 'landSurvey', 'reinforcedFence', 'drones', 'forecast', 'biggerSilo']);
    expect(ids(filterTech(s, all, tq({ status: 'affordable' })))).toEqual(['reinforcedFence', 'forecast']);
    expect(ids(filterTech(s, all, tq({ status: 'locked' })))).toEqual(['exoticCrops', 'turretMk2', 'autoRepair', 'lowFees', 'ticketLicence']);
  });
  it('branch toggles hide branches', () => {
    const r = filterTech(base, all, tq({ branches: { farming: false, defence: true, trade: false } }));
    expect(new Set(r.map((x) => x.branch))).toEqual(new Set(['defence']));
  });
  it('sorts: cost asc/desc and name, ties stable', () => {
    const c = ids(sortTech(base, all, tq({ sort: 'costAsc' })));
    expect(c.slice(0, 3)).toEqual(['betterSeeds', 'reinforcedFence', 'forecast']);
    expect(ids(sortTech(base, all, tq({ sort: 'costDesc' })))[0]).toBe('ticketLicence');
    // 300: irrigation (farming) before drones (defence) -> stable
    const d = ids(sortTech(base, all, tq({ sort: 'costDesc' })));
    expect(d.indexOf('irrigation')).toBeLessThan(d.indexOf('drones'));
    expect(ids(sortTech(base, all, tq({ sort: 'name' })))[0]).toBe('autoRepair');
    expect(ids(sortTech(base, all, tq({})))).toEqual(ids(all));
  });
});

describe('sanitize', () => {
  it('bad input gives defaults, good fields survive', () => {
    expect(sanitizeMarketQuery(null)).toEqual(DEFAULT_MARKET_QUERY);
    expect(sanitizeMarketQuery({ search: 5, chip: 'nope', sort: 'name' })).toEqual({ ...DEFAULT_MARKET_QUERY, sort: 'name' });
    expect(sanitizeTechQuery('x')).toEqual(DEFAULT_TECH_QUERY);
    expect(sanitizeTechQuery({ search: 'a', status: 'owned', branches: { farming: false, junk: 1 } }))
      .toEqual({ ...DEFAULT_TECH_QUERY, search: 'a', status: 'owned', branches: { farming: false, defence: true, trade: true } });
  });
});

describe('showTicket', () => {
  const t = (p: Partial<TechQuery>) => tq(p);
  it('shown for All/Available/Affordable with trade on and search empty or matching "ticket"', () => {
    for (const status of ['all', 'available', 'affordable'] as const) expect(showTicket(t({ status }))).toBe(true);
    expect(showTicket(t({ search: ' Ticket' }))).toBe(true);
    expect(showTicket(t({ search: 'tick' }))).toBe(true);
  });
  it('hidden for Owned/Locked, trade off, or a non-matching search', () => {
    expect(showTicket(t({ status: 'owned' }))).toBe(false);
    expect(showTicket(t({ status: 'locked' }))).toBe(false);
    expect(showTicket(t({ branches: { farming: true, defence: true, trade: false } }))).toBe(false);
    expect(showTicket(t({ search: 'drone' }))).toBe(false);
  });
});
