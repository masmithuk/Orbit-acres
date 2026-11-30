import { describe, it, expect } from 'vitest';
import { describeEvent } from '../../src/ui/eventText';
import { resultLines } from '../../src/ui/results';
import { newGame } from '../../src/core/newGame';
import { fastForward } from '../../src/core/fastForward';
import { resolveBattle } from '../../src/core/battle';

describe('describeEvent', () => {
  it('describes a wave warning with counts', () => {
    const t = describeEvent({ kind: 'waveWarning', wave: { index: 4, day: 9, aliens: [{ type: 'grunt', count: 4 }, { type: 'flyer', count: 1 }] } });
    expect(t).toBe('Wave 4 in 3 days: 4 grunts, 1 flyer');
  });
});

describe('resultLines', () => {
  it('summarises crops, structures, goods and cause lines of a finished battle', () => {
    let s = newGame(7);
    for (let i = 0; i < 20 && !s.battle; i++) s = fastForward(s).state;
    const lines = resultLines(resolveBattle(s));
    expect(lines[0]).toMatch(/^Crops eaten: \d+$/);
    expect(lines[1]).toMatch(/^Structures lost: /);
    expect(lines[2]).toMatch(/^Goods lost: \d+$/);
    expect(lines.length).toBeGreaterThan(3);
  });
  it('is empty without a battle', () => expect(resultLines(newGame(1))).toEqual([]));
});
