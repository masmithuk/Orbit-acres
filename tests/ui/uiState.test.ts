import { describe, it, expect, vi, afterEach } from 'vitest';
import { loadUiState, saveUiState, UI_MARKET_KEY, UI_TECH_KEY } from '../../src/ui/persist';

afterEach(() => vi.unstubAllGlobals());
const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  return m;
};

describe('ui state persistence', () => {
  it('keys', () => {
    expect(UI_MARKET_KEY).toBe('orbit-acres:ui:market');
    expect(UI_TECH_KEY).toBe('orbit-acres:ui:tech');
  });
  it('round-trips through the sanitizer', () => {
    store();
    saveUiState(UI_MARKET_KEY, { a: 1 });
    expect(loadUiState(UI_MARKET_KEY, (r) => r as { a: number }, { a: 0 })).toEqual({ a: 1 });
  });
  it('bad JSON or missing returns defaults', () => {
    store({ [UI_TECH_KEY]: '{oops' });
    expect(loadUiState(UI_TECH_KEY, (r) => r, 'dflt')).toBe('dflt');
    expect(loadUiState(UI_MARKET_KEY, (r) => r, 'dflt')).toBe('dflt');
  });
  it('unavailable storage never throws', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } });
    expect(loadUiState(UI_TECH_KEY, (r) => r, 'd')).toBe('d');
    expect(() => saveUiState(UI_TECH_KEY, {})).not.toThrow();
  });
});
