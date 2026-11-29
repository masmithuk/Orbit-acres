import { describe, it, expect, afterEach } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { withTile } from '../../src/core/farm';
import { resolveBattle } from '../../src/core/battle';
import { tick, shouldStop } from '../../src/core/tick';
import { fastForward } from '../../src/core/fastForward';
import { finishBattle } from '../../src/core/finishBattle';
import { planNextWave } from '../../src/core/waves';
import type { Action, GameEvent, GameState } from '../../src/core/state';

const ready = (s: GameState, x: number, y: number, growth: number): GameState =>
  withTile(s, x, y, { kind: 'plot', crop: { id: 'spudroot', growth, ready: false, daysReady: 0 } });
const noWaves = (s: GameState): GameState => ({ ...s, nextWave: { ...s.nextWave, day: 100000 } });
const kinds = (e: GameEvent[]) => e.map((x) => x.kind);

const shockChance = config.market.shockChancePerDay;
afterEach(() => {
  config.market.shockChancePerDay = shockChance;
});

describe('tick', () => {
  it('advances the day and is pure', () => {
    const s = newGame(1);
    const frozen = JSON.stringify(s);
    const r = tick(s);
    expect(r.state.day).toBe(s.day + 1);
    expect(JSON.stringify(s)).toBe(frozen);
  });
  it('order: crop ready and wave arrive on the same day -> both events, battle set', () => {
    let s = newGame(1);
    s = ready(s, 6, 6, config.crops.spudroot.growDays - 1);
    s = { ...s, day: s.nextWave.day - 1 };
    config.market.shockChancePerDay = 0;
    const r = tick(s);
    expect(r.state.day).toBe(s.nextWave.day);
    expect(kinds(r.events)).toEqual(['harvestReady', 'waveArrived']);
    expect(r.state.battle).not.toBeNull();
  });
  it('order: spoil runs before deliveries, so a lot landing today is not spoiled today', () => {
    config.market.shockChancePerDay = 0;
    let s = noWaves({ ...newGame(1), silo: { starberry: 100 } });
    s = { ...s, orders: [{ id: 1, good: 'starberry', qty: 100, supplier: 'orbital', arrivesDay: s.day + 1, paid: 1 }], nextOrderId: 2 };
    const r = tick(s);
    expect(r.state.orders).toEqual([]);
    expect(r.state.silo.starberry).toBe(95 + 100); // only the stock already held spoiled
  });
  it('is a no-op during a battle or when not playing', () => {
    const s = newGame(1);
    const b = tick({ ...s, day: s.nextWave.day - 1 }).state;
    expect(b.battle).not.toBeNull();
    expect(tick(b)).toEqual({ state: b, events: [] });
    const lost: GameState = { ...s, status: 'lost' };
    expect(tick(lost)).toEqual({ state: lost, events: [] });
  });
  it('skips the bankrupt check when a battle just started', () => {
    let s = newGame(1);
    s = { ...s, cash: 0, silo: {}, day: s.nextWave.day - 1 };
    const r = tick(s);
    expect(r.state.battle).not.toBeNull();
    expect(r.state.status).toBe('playing');
    expect(kinds(r.events)).not.toContain('gameOver');
  });
  it('reports bankruptcy on a normal day', () => {
    config.market.shockChancePerDay = 0;
    const s = noWaves({ ...newGame(1), cash: 0, silo: {} });
    const r = tick(s);
    expect(r.state.status).toBe('lost');
    expect(r.events).toContainEqual({ kind: 'gameOver', reason: 'bankrupt' });
  });
});

describe('shouldStop', () => {
  it('stops on everything except cropRotted', () => {
    expect(shouldStop([])).toBe(false);
    expect(shouldStop([{ kind: 'cropRotted', x: 0, y: 0 }])).toBe(false);
    expect(shouldStop([{ kind: 'cropRotted', x: 0, y: 0 }, { kind: 'waveArrived' }])).toBe(true);
    expect(shouldStop([{ kind: 'harvestReady', x: 0, y: 0 }])).toBe(true);
    expect(shouldStop([{ kind: 'gameOver', reason: 'bankrupt' }])).toBe(true);
  });
});

describe('fastForward', () => {
  it('stops on harvestReady', () => {
    config.market.shockChancePerDay = 0;
    const s = ready(noWaves(newGame(1)), 6, 6, 0);
    const r = fastForward(s);
    expect(r.days).toBe(config.crops.spudroot.growDays);
    expect(kinds(r.events)).toContain('harvestReady');
    expect(r.state.day).toBe(s.day + r.days);
  });
  it('runs maxDays (30) on an idle farm with no waves/shocks', () => {
    config.market.shockChancePerDay = 0;
    const s = noWaves(newGame(1));
    const r = fastForward(s);
    expect(r.days).toBe(config.ffMaxDays);
    expect(r.days).toBe(30);
    expect(r.state.day).toBe(s.day + 30);
    expect(r.events).toEqual([]);
    expect(fastForward(s, 5).days).toBe(5);
  });
  it('stops at the warning, then when the battle starts; events are concatenated', () => {
    config.market.shockChancePerDay = 0;
    const s = newGame(1);
    const w = fastForward(s);
    expect(kinds(w.events)).toEqual(['waveWarning']);
    expect(w.days).toBe(s.nextWave.day - config.waves.warnDays - s.day);
    const r = fastForward(w.state);
    expect(r.state.battle).not.toBeNull();
    expect(kinds(r.events)).toEqual(['waveArrived']);
    expect(w.days + r.days).toBe(s.nextWave.day - s.day);
  });
  it('never runs when a battle is active', () => {
    const b = tick({ ...newGame(1), day: 5 }).state;
    expect(b.battle).not.toBeNull();
    const r = fastForward(b);
    expect(r).toEqual({ state: b, events: [], days: 0 });
  });
  it('stops when the game is lost', () => {
    config.market.shockChancePerDay = 0;
    const r = fastForward(noWaves({ ...newGame(1), cash: 0, silo: {} }));
    expect(r.state.status).toBe('lost');
    expect(r.days).toBe(1);
  });
});

describe('finishBattle', () => {
  const fought = (s: GameState): GameState => resolveBattle(tick({ ...s, day: s.nextWave.day - 1 }).state);
  it('requires a finished battle', () => {
    const s = newGame(1);
    expect(finishBattle(s)).toEqual({ state: s, events: [] });
    const b = tick({ ...s, day: s.nextWave.day - 1 }).state;
    expect(finishBattle(b)).toEqual({ state: b, events: [] });
  });
  it('normal path: plans the next wave, clears the battle, no re-arrival', () => {
    const s = fought(newGame(1));
    const expected = planNextWave(s);
    const r = finishBattle(s);
    expect(r.state.battle).toBeNull();
    expect(r.state.nextWave).toEqual(expected);
    expect(r.state.nextWave.index).toBe(2);
    expect(kinds(r.events)).not.toContain('waveArrived');
    config.market.shockChancePerDay = 0;
    const t = tick(r.state);
    expect(kinds(t.events)).not.toContain('waveArrived');
    expect(t.state.battle).toBeNull();
  });
  it('3-day interval: warning due the same day is emitted', () => {
    const base = newGame(1);
    // wave index 9 -> interval = max(3, 6 - floor(8/3)) = 4; use index 12 -> max(3, 6-3)=3
    const s0: GameState = { ...base, nextWave: { index: 12, day: 40, aliens: [{ type: 'grunt', count: 1 }] } };
    const s = fought(s0);
    expect(s.day).toBe(40);
    const r = finishBattle(s);
    expect(r.state.nextWave.day).toBe(43);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]?.kind).toBe('waveWarning');
    expect(r.state.nextWave.index).toBe(13);
  });
  it('lost game is returned unchanged', () => {
    const s = { ...fought(newGame(1)), status: 'lost' as const };
    const r = finishBattle(s);
    expect(r.state).toBe(s);
    expect(r.events).toEqual([]);
  });
  it('applies auto repair', () => {
    let s = fought(newGame(1));
    s = { ...s, tech: ['autoRepair'] };
    const hurt = s.map.tiles.findIndex((t) => t.structure?.type === 'farmhouse');
    const tiles = s.map.tiles.slice();
    const t = tiles[hurt]!;
    tiles[hurt] = { ...t, structure: { type: 'farmhouse', hp: 10 } };
    s = { ...s, map: { ...s.map, tiles } };
    const r = finishBattle(s);
    expect(r.state.map.tiles[hurt]?.structure?.hp).toBeGreaterThan(10);
  });
});

describe('determinism', () => {
  let okCount = 0;
  function script(seed: number): GameState {
    okCount = 0;
    let s = newGame(seed);
    const a = (act: Action) => {
      const r = apply(s, act);
      if (r.ok) {
        s = r.state;
        okCount++;
      }
    };
    let n = 0;
    const cells: [number, number][] = [[6, 6], [6, 7], [6, 8], [7, 6], [7, 8], [8, 6], [8, 8], [9, 9]];
    while (n < 80) {
      const [x, y] = cells[n % cells.length]!;
      a({ type: 'plant', x, y, crop: n % 3 === 0 ? 'glowgrain' : 'spudroot' });
      a({ type: 'harvest', x, y });
      a({ type: 'buy', good: 'seed:spudroot', qty: 2, supplier: 'orbital' });
      a({ type: 'sell', good: 'spudroot', qty: 1 });
      a({ type: 'buy', good: 'fencePart', qty: 1, supplier: 'orbital' });
      a({ type: 'clear', x: 5, y: 5 + (n % 3) });
      if (n % 4 === 0) {
        const ff = fastForward(s, 10);
        s = ff.state;
        if (s.battle) {
          s = resolveBattle(s);
          s = finishBattle(s).state;
        }
      }
      if (s.status !== 'playing') break;
      n++;
    }
    return s;
  }
  it('two runs from the same seed are deep-equal (>=50 actions)', () => {
    const a = script(7);
    const successes = okCount;
    const b = script(7);
    expect(successes).toBeGreaterThanOrEqual(50);
    expect(okCount).toBe(successes);
    expect(a).toEqual(b);
    expect(a.day).toBeGreaterThan(10);
    expect(script(8)).not.toEqual(a);
  });
});

describe('multi-wave', () => {
  it('5 consecutive waves arrive exactly once each with strictly increasing index', () => {
    config.market.shockChancePerDay = 0;
    let s = newGame(3);
    const arrived: number[] = [];
    for (let guard = 0; guard < 500 && arrived.length < 5 && s.status === 'playing'; guard++) {
      const ff = fastForward(s);
      s = ff.state;
      const n = ff.events.filter((e) => e.kind === 'waveArrived').length;
      if (n) {
        expect(n).toBe(1);
        expect(s.battle).not.toBeNull();
        arrived.push(s.nextWave.index);
        // The idle farm would lose to wave 2, so close each battle as a repelled wave.
        s = { ...s, battle: { ...s.battle!, aliens: [], done: true } };
        s = finishBattle(s).state;
        expect(s.battle).toBeNull();
      }
    }
    expect(arrived.length).toBe(5);
    expect(arrived).toEqual([1, 2, 3, 4, 5]);
  });
});
