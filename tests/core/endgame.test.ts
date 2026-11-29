import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { withTile } from '../../src/core/farm';
import { buyPrice } from '../../src/core/market';
import { checkBankrupt, score } from '../../src/core/endgame';
import type { GameState } from '../../src/core/state';

const broke = (): GameState => ({ ...newGame(1), cash: 0, silo: {} });

describe('checkBankrupt', () => {
  it('loses when broke with nothing planted or stored', () => {
    const s = broke();
    const r = checkBankrupt(s);
    expect(r.state.status).toBe('lost');
    expect(r.state.lostReason).toBe('bankrupt');
    expect(r.events).toEqual([{ kind: 'gameOver', reason: 'bankrupt' }]);
    expect(s.status).toBe('playing');
  });
  it('does not trigger when cash covers the cheapest seed', () => {
    const s = newGame(1);
    s.cash = buyPrice(s, 'seed:spudroot');
    expect(checkBankrupt(s).state.status).toBe('playing');
    s.cash = buyPrice(s, 'seed:spudroot') - 0.01;
    expect(checkBankrupt({ ...s, silo: {} }).state.status).toBe('lost');
  });
  it('does not trigger while a crop is planted', () => {
    const s = withTile(broke(), 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 0, ready: false, daysReady: 0 } });
    const r = checkBankrupt(s);
    expect(r.state.status).toBe('playing');
    expect(r.events).toEqual([]);
  });
  it('does not trigger when silo goods are worth a seed, does when worth less', () => {
    const rich = { ...broke(), silo: { spudroot: 5 } };
    expect(checkBankrupt(rich).state.status).toBe('playing');
    const poor = { ...broke(), silo: { spudroot: 0, fencePart: 0 } };
    expect(checkBankrupt(poor).state.status).toBe('lost');
    const tiny = broke();
    tiny.markets.local.prices.spudroot = 0.5;
    expect(checkBankrupt({ ...tiny, silo: { spudroot: 1 } }).state.status).toBe('lost');
  });
  it('ignores voidmelon seed price unless unlocked', () => {
    const s = broke();
    s.markets.local.prices['seed:spudroot'] = 1000;
    s.markets.local.prices['seed:glowgrain'] = 1000;
    s.markets.local.prices['seed:starberry'] = 1000;
    s.markets.local.prices['seed:voidmelon'] = 1;
    s.cash = 5;
    expect(checkBankrupt(s).state.status).toBe('lost');
    expect(checkBankrupt({ ...s, tech: ['betterSeeds', 'irrigation', 'exoticCrops'] }).state.status).toBe('playing');
  });
  it('is a no-op when the game is not playing', () => {
    const s = { ...broke(), status: 'won' as const };
    expect(checkBankrupt(s)).toEqual({ state: s, events: [] });
  });
});

describe('score', () => {
  it('won: base - day*50 + floor(cash)', () => {
    expect(score({ ...newGame(1), status: 'won', day: 20, cash: 1234.9 })).toBe(10000 - 1000 + 1234);
  });
  it('floors the day bonus at 0', () => {
    expect(score({ ...newGame(1), status: 'won', day: 500, cash: 10.5 })).toBe(10);
  });
  it('lost scores 0', () => {
    expect(score({ ...newGame(1), status: 'lost', day: 5, cash: 9999 })).toBe(0);
  });
});

describe('game over blocks actions', () => {
  it('rejects every action when not playing, incl. a second buyTicket after winning', () => {
    let s: GameState = { ...newGame(1), cash: 20000, tech: ['ticketLicence'] };
    const r1 = apply(s, { type: 'buyTicket' });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    s = r1.state;
    expect(s.status).toBe('won');
    expect(apply(s, { type: 'buyTicket' })).toEqual({ ok: false, error: 'Game over' });
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 1, supplier: 'orbital' })).toEqual({ ok: false, error: 'Game over' });
    const lost = { ...newGame(1), status: 'lost' as const };
    expect(apply(lost, { type: 'clear', x: 0, y: 0 })).toEqual({ ok: false, error: 'Game over' });
    expect(apply(lost, { type: 'panic', kind: 'flare' })).toEqual({ ok: false, error: 'Game over' });
    expect(config.score.base).toBe(10000);
  });
});

describe('lowFunds', () => {
  it('true only when cash < cheapest seed and nothing planted', async () => {
    const { lowFunds } = await import('../../src/core/endgame');
    expect(lowFunds(newGame(1))).toBe(false);
    expect(lowFunds({ ...newGame(1), cash: 0 })).toBe(true);
    const planted = withTile({ ...newGame(1), cash: 0 }, 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 0, ready: false, daysReady: 0 } });
    expect(lowFunds(planted)).toBe(false);
  });
});
