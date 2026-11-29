import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { fastForward } from '../../src/core/fastForward';
import { onBattleStart } from '../../src/ui/app';
import { describeEvent } from '../../src/ui/eventText';

describe('onBattleStart (T11 default hook)', () => {
  it('resolves the battle, closes it and reports loss lines', () => {
    let s = newGame(7);
    for (let i = 0; i < 20 && !s.battle && s.status === 'playing'; i++) s = fastForward(s).state;
    expect(s.battle).not.toBeNull();
    const r = onBattleStart(s);
    expect(r.lines.length).toBeGreaterThan(0);
    if (r.state.status === 'playing') expect(r.state.battle).toBeNull();
  });
});

describe('describeEvent', () => {
  it('describes a wave warning with counts', () => {
    const t = describeEvent({ kind: 'waveWarning', wave: { index: 2, day: 9, aliens: [{ type: 'grunt', count: 4 }, { type: 'flyer', count: 1 }] } });
    expect(t).toBe('Wave 2 in 3 days: 4 grunts, 1 flyer');
  });
});
