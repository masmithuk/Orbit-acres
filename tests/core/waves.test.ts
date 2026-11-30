import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { farmAttraction, waveAliens, planNextWave, checkWave } from '../../src/core/waves';
import type { GameState, WaveSpec } from '../../src/core/state';

const count = (w: { aliens: WaveSpec['aliens'] }, t: string) => w.aliens.find((a) => a.type === t)?.count ?? 0;
const total = (w: { aliens: WaveSpec['aliens'] }) => w.aliens.reduce((n, a) => n + a.count, 0);

function withMelons(s: GameState, n: number): GameState {
  const tiles = s.map.tiles.slice();
  let placed = 0;
  for (let i = 0; i < tiles.length && placed < n; i++) {
    if (tiles[i]?.kind === 'cleared') {
      tiles[i] = { kind: 'plot', crop: { id: 'voidmelon', growth: 0, ready: false, daysReady: 0 } };
      placed++;
    }
  }
  return { ...s, map: { ...s.map, tiles } };
}

describe('waves', () => {
  it('first wave is index 1 on day 6, warned on day 3', () => {
    const s = newGame(1);
    expect(s.nextWave.index).toBe(1);
    expect(s.nextWave.day).toBe(6);
    expect(s.nextWave.aliens).toEqual([{ type: 'grunt', count: 3 }]);
    const early = checkWave({ ...s, day: 2 });
    expect(early.events).toEqual([]);
    const warn = checkWave({ ...s, day: 3 });
    expect(warn.events).toEqual([{ kind: 'waveWarning', wave: warn.state.nextWave }]);
    const arr = checkWave({ ...s, day: 6 });
    expect(arr.events).toEqual([{ kind: 'waveArrived' }]);
    expect(arr.state.day).toBe(6);
  });

  it('interval shrinks every 3 waves and never goes below 3', () => {
    let s = newGame(1);
    const days = [s.nextWave.day];
    for (let i = 0; i < 20; i++) {
      s = { ...s, nextWave: planNextWave(s) };
      days.push(s.nextWave.day);
    }
    const gaps = days.slice(1).map((d, i) => d - days[i]!);
    expect(gaps.slice(0, 7)).toEqual([6, 6, 6, 5, 5, 5, 4]);
    expect(Math.min(...gaps)).toBe(3);
    expect(gaps[gaps.length - 1]).toBe(3);
    expect(s.nextWave.index).toBe(21);
  });

  it('mix: flyers from wave 3, raiders from wave 4', () => {
    const s = newGame(1);
    expect(count({ aliens: waveAliens(s, 2) }, 'flyer')).toBe(0);
    expect(count({ aliens: waveAliens(s, 3) }, 'flyer')).toBe(1);
    expect(count({ aliens: waveAliens(s, 3) }, 'raider')).toBe(0);
    expect(count({ aliens: waveAliens(s, 4) }, 'raider')).toBe(1);
    expect(waveAliens(s, 8).every((a) => a.count > 0)).toBe(true);
    expect(total({ aliens: waveAliens(s, 8) })).toBe(3 + 7);
  });

  it('more voidmelons means more aliens', () => {
    const base = newGame(1);
    const rich = withMelons(base, 5);
    expect(farmAttraction(base)).toBe(0);
    expect(farmAttraction(rich)).toBe(5 * config.crops.voidmelon.attraction);
    expect(total({ aliens: waveAliens(rich, 1) })).toBeGreaterThan(total({ aliens: waveAliens(base, 1) }));
  });

  it('warning day recomputes aliens with current attraction', () => {
    const s = withMelons({ ...newGame(1), day: 3 }, 5);
    const r = checkWave(s);
    expect(total(r.state.nextWave)).toBe(3 + 3);
    expect(r.events).toEqual([{ kind: 'waveWarning', wave: r.state.nextWave }]);
    expect(s.nextWave.aliens).toEqual([{ type: 'grunt', count: 3 }]);
  });

  it('is deterministic for a seed and action sequence', () => {
    const run = () => {
      let s = newGame(7);
      const r = apply(s, { type: 'plant', x: 6, y: 6, crop: 'spudroot' });
      if (r.ok) s = r.state;
      return checkWave({ ...s, day: 3 });
    };
    expect(run()).toEqual(run());
  });
});

describe('checkWave overshoot', () => {
  it('arrives when the day has passed the wave day', () => {
    const s = { ...newGame(1) };
    const late = { ...s, day: s.nextWave.day + 2 };
    expect(checkWave(late).events.map((e) => e.kind)).toEqual(['waveArrived']);
  });
  it('still only warns (not arrives) on the exact warning day', () => {
    const s = newGame(1);
    const w = { ...s, day: s.nextWave.day - config.waves.warnDays };
    expect(checkWave(w).events.map((e) => e.kind)).toEqual(['waveWarning']);
  });
  it('emits nothing before the warning day', () => {
    const s = newGame(1);
    expect(checkWave({ ...s, day: s.nextWave.day - config.waves.warnDays - 1 }).events).toEqual([]);
  });
});

describe('wave guidance text', () => {
  it('is appended per wave', async () => {
    const { waveHint } = await import('../../src/core/waves');
    expect(waveHint(1)).toBe('Build turrets; drones stop flyers.');
    expect(waveHint(3)).toBe('Flyers ignore fences — research Drones.');
    expect(waveHint(2)).toBe(config.guidance.flyerSoon);
    expect(waveHint(4)).toBe('');
  });
});
