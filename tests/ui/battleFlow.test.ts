import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { fastForward } from '../../src/core/fastForward';
import { serialize } from '../../src/core/save';
import { stepBattleFlow } from '../../src/ui/battleFlow';
import { bootState } from '../../src/ui/boot';
import { config } from '../../src/core/config';
import { lowFunds } from '../../src/core/endgame';
import { describeWave } from '../../src/ui/labels';
import type { GameState } from '../../src/core/state';

function midWave(seed = 7): GameState {
  let s = newGame(seed);
  for (let i = 0; i < 20 && !s.battle && s.status === 'playing'; i++) s = fastForward(s).state;
  if (!s.battle) throw new Error('no battle');
  return s;
}

describe('stepBattleFlow', () => {
  it('saves exactly once, on the step that finishes the battle, and reload gives identical results', () => {
    const saves: GameState[] = [];
    let s = midWave();
    let steps = 0;
    while (!s.battle?.done && steps++ < 500) s = stepBattleFlow(s, (x) => saves.push(x)).state;
    expect(s.battle?.done).toBe(true);
    expect(saves).toHaveLength(1);
    expect(saves[0]).toEqual(s);
    const reloaded = bootState(serialize(saves[0]!)).state;
    expect(reloaded).toEqual(s);
    // stepping an already-done battle does not save again
    const again = stepBattleFlow(s, (x) => saves.push(x));
    expect(again.finished).toBe(false);
    expect(saves).toHaveLength(1);
  });
});

describe('guidance text', () => {
  it('wave warnings carry hints for wave 1 and the first flyer wave', () => {
    const w = (index: number) => ({ index, day: 9, aliens: [{ type: 'grunt' as const, count: 3 }] });
    expect(describeWave(w(1), 3)).toContain(config.guidance.wave1);
    expect(describeWave(w(3), 3)).toContain('Flyers ignore fences — research Drones.');
    expect(describeWave(w(2), 3)).toBe(`Wave 2 in 3 days: 3 grunts. ${config.guidance.flyerSoon}`);
    expect(describeWave(w(4), 3)).toBe('Wave 4 in 3 days: 3 grunts');
  });
  it('low-funds warning text and trigger', () => {
    expect(config.guidance.lowFunds).toBe('Low funds: sell goods or plant now — you lose if broke at day end.');
    expect(lowFunds({ ...newGame(1), cash: 0 })).toBe(true);
    expect(lowFunds(newGame(1))).toBe(false);
  });
});
