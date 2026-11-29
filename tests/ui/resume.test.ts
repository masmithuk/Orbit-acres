import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { fastForward } from '../../src/core/fastForward';
import { serialize } from '../../src/core/save';
import { bootState } from '../../src/ui/boot';
import type { GameState } from '../../src/core/state';

function midWave(seed = 7): GameState {
  let s = newGame(seed);
  for (let i = 0; i < 20 && !s.battle && s.status === 'playing'; i++) s = fastForward(s).state;
  if (!s.battle) throw new Error('no battle');
  return s;
}

describe('bootState', () => {
  it('missing save: new game, no notice, not resumed', () => {
    const r = bootState(null, 5);
    expect(r.state).toEqual(newGame(5));
    expect(r.notice).toBeUndefined();
    expect(r.resumedBattle).toBe(false);
  });
  it('ignores an invalid seed param', () => {
    expect(bootState(null, 0).state.seed).toBeGreaterThan(0);
    expect(bootState(null, undefined).state.status).toBe('playing');
  });
  it('normal save: loaded as-is', () => {
    const s = newGame(9);
    const r = bootState(serialize(s));
    expect(r.state).toEqual(s);
    expect(r.notice).toBeUndefined();
    expect(r.resumedBattle).toBe(false);
  });
  it('mid-wave save: battle resolved (done) and resumedBattle true', () => {
    const s = midWave();
    expect(s.battle?.done).toBe(false);
    const r = bootState(serialize(s));
    expect(r.resumedBattle).toBe(true);
    expect(r.state.battle?.done).toBe(true);
  });
  it('saved done battle: resumed true, left as is', () => {
    const done = bootState(serialize(midWave())).state;
    const r = bootState(serialize(done));
    expect(r.resumedBattle).toBe(true);
    expect(r.state).toEqual(done);
  });
  it('tampered save: new game with the tampered notice', () => {
    const raw = serialize(newGame(1));
    const r = bootState(raw.slice(0, -1) + (raw.endsWith('0') ? '1' : '0'), 11);
    expect(r.notice).toBe('Save data was modified or damaged — starting fresh');
    expect(r.state).toEqual(newGame(11));
  });
  it('corrupt or wrong version: new game with notice', () => {
    for (const raw of ['{', '{}', JSON.stringify({ ...newGame(1), version: 3 })]) {
      const r = bootState(raw, 11);
      expect(r.notice).toBe("Save couldn't be loaded, starting fresh");
      expect(r.state).toEqual(newGame(11));
      expect(r.resumedBattle).toBe(false);
    }
  });
});
