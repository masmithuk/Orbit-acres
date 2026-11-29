import { describe, it, expect, vi, afterEach } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { blockedReason } from '../../src/ui/contextActions';
import { buyBlockedReason, maxAmount, maxBuyQty, parseAmount, stepAmount } from '../../src/ui/marketPanel';
import { buyPrice } from '../../src/core/market';
import { createPriceTracker } from '../../src/ui/priceTracker';
import { h } from '../../src/ui/dom';
import { config } from '../../src/core/config';
import { withTile } from '../../src/core/farm';

afterEach(() => vi.unstubAllGlobals());

describe('h()', () => {
  it('throws on a non-function on* value', () => {
    vi.stubGlobal('document', { createElement: () => ({ addEventListener() {}, setAttribute() {}, append() {} }) });
    expect(() => h('button', { onClick: 'oops' as never })).toThrow(/onClick/);
    expect(() => h('button', { onClick: () => {} })).not.toThrow();
    expect(() => h('button', { onClick: null })).not.toThrow();
  });
});

describe('blockedReason', () => {
  it('names the silo-full reason for a ready crop', () => {
    let s = newGame(1);
    s = withTile(s, 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 9, ready: true, daysReady: 0 } });
    expect(blockedReason(s, 6, 6)).toBeNull();
    s = { ...s, silo: { spudroot: config.siloStorage.base + config.storage.houseCap } };
    expect(blockedReason(s, 6, 6)).toBe('Silo full');
    expect(blockedReason(s, 0, 0)).toBeNull();
  });
});

describe('price tracker', () => {
  it('keeps previous-day prices across renders and day changes', () => {
    const t = createPriceTracker();
    const s = newGame(1);
    t.observe(s);
    expect(t.prev()).toEqual({});
    t.observe(s);
    const s2 = { ...s, day: s.day + 1, markets: { local: { ...s.markets.local, prices: { ...s.markets.local.prices, spudroot: 99 } } } };
    t.observe(s2);
    expect(t.prev().spudroot).toBe(s.markets.local.prices.spudroot);
    t.observe(s2);
    expect(t.prev().spudroot).toBe(s.markets.local.prices.spudroot);
  });
});

describe('maxBuyQty', () => {
  it('is min(affordable, free storage) and never negative', () => {
    const s = { ...newGame(1), silo: {}, cash: 1000 };
    expect(maxBuyQty({ ...s, cash: 0 }, 'fencePart')).toBe(0);
    expect(maxBuyQty({ ...s, cash: 100000 }, 'fencePart')).toBe(110);
    const afford = Math.floor(1000 / buyPrice(s, 'turretKit'));
    expect(maxBuyQty(s, 'turretKit')).toBe(afford);
  });
});

describe('amount control', () => {
  it('− floors at 1, + adds 1', () => {
    expect(stepAmount(1, -1)).toBe(1);
    expect(stepAmount(5, -1)).toBe(4);
    expect(stepAmount(5, 1)).toBe(6);
  });
  it('Max = min(affordable, free storage), at least 1', () => {
    const s = { ...newGame(1), silo: {}, cash: 100000 };
    expect(maxAmount(s, 'fencePart')).toBe(110); // storage-limited
    const poor = { ...s, cash: 25 };
    expect(maxAmount(poor, 'fencePart')).toBe(Math.floor(25 / buyPrice(poor, 'fencePart'))); // cash-limited
    expect(maxAmount({ ...s, cash: 0 }, 'fencePart')).toBe(1);
  });
});

describe('parseAmount', () => {
  it('falls back to 1 for empty, non-numeric, non-integer and < 1', () => {
    for (const raw of ['', '  ', 'abc', '2.5', '-3', '0', 'NaN', '1e1x']) expect(parseAmount(raw, 50)).toBe(1);
  });
  it('accepts integers and clamps to max when max >= 1', () => {
    expect(parseAmount('25', 50)).toBe(25);
    expect(parseAmount('999', 50)).toBe(50);
    expect(parseAmount('50', 50)).toBe(50);
  });
  it('does not clamp above when max < 1', () => {
    expect(parseAmount('999', 0)).toBe(999);
  });
});

describe('stepAmount bounds', () => {
  it('±10 floors at 1 and caps at max', () => {
    expect(stepAmount(5, -10, 50)).toBe(1);
    expect(stepAmount(15, -10, 50)).toBe(5);
    expect(stepAmount(45, 10, 50)).toBe(50);
    expect(stepAmount(50, 1, 50)).toBe(50);
    expect(stepAmount(5, 10, 0)).toBe(15); // max < 1: no upper clamp
    expect(stepAmount(5, 10)).toBe(15);
  });
});

describe('buyBlockedReason', () => {
  it('names why a buy is impossible', () => {
    const s = { ...newGame(1), silo: {}, cash: 100000 };
    expect(buyBlockedReason(s, 'fencePart')).toBeNull();
    expect(buyBlockedReason({ ...s, cash: 0 }, 'fencePart')).toBe("Can't afford");
    expect(buyBlockedReason({ ...s, silo: { fencePart: 110 } }, 'fencePart')).toBe('No storage space');
  });
});
