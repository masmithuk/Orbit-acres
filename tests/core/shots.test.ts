import { describe, it, expect } from 'vitest';
import { config } from '../../src/core/config';
import { withTile } from '../../src/core/farm';
import { newGame } from '../../src/core/newGame';
import { battleStep, panic, startBattle } from '../../src/core/battle';
import { deserialize, serialize } from '../../src/core/save';
import type { Alien, AlienType, GameState, Shot, StructureType } from '../../src/core/state';

const alien = (id: number, type: AlienType, x: number, y: number, hp = config.aliens[type].hp): Alien => ({ id, type, x, y, hp, path: [] });
const struct = (s: GameState, x: number, y: number, type: StructureType): GameState =>
  withTile(s, x, y, { kind: 'structure', structure: { type, hp: config.structures[type].hp } });
/** Battle with exactly these aliens (no wave spawn). */
const battleWith = (s: GameState, aliens: Alien[]): GameState => {
  const b = startBattle({ ...s, nextWave: { ...s.nextWave, aliens: [] } });
  return { ...b, battle: { ...b.battle!, aliens } };
};
const shotsOf = (s: GameState, kind?: Shot['kind']) => (s.battle?.shots ?? []).filter((x) => !kind || x.kind === kind);
const crops = (s: GameState): GameState => {
  for (const [x, y] of [[6, 6], [9, 6], [6, 9], [9, 9]] as const)
    s = withTile(s, x, y, { kind: 'plot', crop: { id: 'spudroot', growth: 0, ready: false, daysReady: 0 } });
  return s;
};

describe('BattleState.shots (UAT12)', () => {
  it('startBattle starts with no shots', () => {
    const s = startBattle({ ...newGame(1), nextWave: { ...newGame(1).nextWave, aliens: [{ type: 'grunt', count: 3 }] } });
    expect(s.battle!.shots).toEqual([]);
  });

  it('a turret records a shot from its tile to the target (pre-move position)', () => {
    const s = battleWith(struct(newGame(1), 3, 3, 'turret'), [alien(1, 'grunt', 3, 5)]);
    const n = battleStep(s);
    expect(shotsOf(n, 'turret')).toEqual([{ from: [3, 3], to: [3, 5], kind: 'turret', targetId: 1, killed: false }]);
    expect(n.battle!.aliens[0]!.hp).toBe(config.aliens.grunt.hp - config.structures.turret.dmg!);
  });

  it('killed is true when the shot drops the target to 0 hp, and the target is removed', () => {
    const s = battleWith(struct(newGame(1), 3, 3, 'turret'), [alien(4, 'raider', 4, 4, 5)]);
    const n = battleStep(s);
    expect(shotsOf(n, 'turret')).toEqual([{ from: [3, 3], to: [4, 4], kind: 'turret', targetId: 4, killed: true }]);
    expect(n.battle!.aliens.find((a) => a.id === 4)).toBeUndefined();
  });

  it('drone pads shoot flyers only; turrets prefer walkers and only shoot flyers with no walker in range', () => {
    let s = struct(struct(newGame(1), 3, 3, 'drone'), 12, 12, 'turret');
    s = battleWith(s, [alien(1, 'grunt', 3, 4), alien(2, 'flyer', 12, 13), alien(3, 'grunt', 12, 14)]);
    const n = battleStep(s);
    expect(shotsOf(n, 'drone')).toEqual([]);
    expect(shotsOf(n, 'turret').map((x) => x.targetId)).toEqual([3]);
    const solo = battleStep(battleWith(struct(newGame(1), 12, 12, 'turret'), [alien(2, 'flyer', 12, 13)]));
    expect(shotsOf(solo, 'turret').map((x) => x.targetId)).toEqual([2]);
    const m = battleStep(battleWith(struct(newGame(1), 3, 3, 'drone'), [alien(2, 'flyer', 5, 3)]));
    expect(shotsOf(m, 'drone')).toEqual([{ from: [3, 3], to: [5, 3], kind: 'drone', targetId: 2, killed: false }]);
  });

  it('neighbour shots come from the farmhouse', () => {
    let s = battleWith(newGame(1), [alien(1, 'grunt', 7, 4)]);
    s = { ...s, cash: 1000 };
    const r = panic(s, { type: 'panic', kind: 'neighbour' });
    if (!r.ok) throw new Error(r.error);
    const n = battleStep(r.state);
    expect(shotsOf(n, 'neighbour')).toEqual([{ from: [7, 7], to: [7, 4], kind: 'neighbour', targetId: 1, killed: false }]);
  });

  it('farmer jabs are recorded from the farmer (after moving) to an alien within reach', () => {
    let s = battleWith(crops(newGame(1)), [alien(1, 'grunt', 1, 7), alien(2, 'raider', 14, 8)]);
    let seen = 0;
    for (let i = 0; i < 60 && !s.battle!.done; i++) {
      const prev = s;
      s = battleStep(s);
      for (const shot of shotsOf(s, 'farmer')) {
        seen++;
        expect(shot.from).toEqual([s.battle!.farmer.x, s.battle!.farmer.y]);
        expect(Math.abs(shot.from[0] - shot.to[0]) + Math.abs(shot.from[1] - shot.to[1])).toBeLessThanOrEqual(config.battle.farmer.reach);
        expect(prev.battle!.aliens.some((a) => a.id === shot.targetId)).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('shots are replaced each step (no shooter in range -> empty)', () => {
    const s = battleWith(struct(newGame(1), 3, 3, 'turret'), [alien(1, 'grunt', 3, 5)]);
    const n = battleStep(s);
    const far = { ...n, battle: { ...n.battle!, aliens: [alien(1, 'grunt', 14, 14)] } };
    expect(battleStep(far).battle!.shots).toEqual([]);
  });

  it('battleStep does not mutate the previous shots and is deterministic', () => {
    const s = battleWith(struct(newGame(1), 3, 3, 'turret'), [alien(1, 'grunt', 3, 5)]);
    const n = battleStep(s);
    const before = JSON.stringify(n);
    const a = battleStep(n);
    const b = battleStep(n);
    expect(JSON.stringify(n)).toBe(before);
    expect(a).toEqual(b);
    expect(a.battle!.shots).not.toBe(n.battle!.shots);
  });

  it('old saves without shots load with shots = []', () => {
    const s = battleWith(newGame(1), [alien(1, 'grunt', 3, 5)]);
    const legacy: Partial<typeof s.battle> = { ...s.battle! };
    delete legacy.shots;
    const raw = serialize({ ...s, battle: legacy } as unknown as GameState);
    const loaded = deserialize(raw);
    if (!('state' in loaded)) throw new Error('load failed');
    expect(loaded.state.battle!.shots).toEqual([]);
    const garbage = serialize({ ...s, battle: { ...s.battle!, shots: 'x' } } as unknown as GameState);
    const g = deserialize(garbage);
    if (!('state' in g)) throw new Error('load failed');
    expect(g.state.battle!.shots).toEqual([]);
  });

  it('Flare: leavers are listed in battle.fled (not as kills); the next step resets it', () => {
    const s0 = startBattle({ ...newGame(1), nextWave: { ...newGame(1).nextWave, aliens: [] } });
    expect(s0.battle!.fled).toEqual([]);
    let s = battleWith(newGame(1), [alien(1, 'grunt', 1, 1), alien(2, 'grunt', 7, 5), alien(3, 'grunt', 14, 14), alien(4, 'grunt', 6, 7), alien(5, 'grunt', 8, 8)]);
    s = { ...s, cash: 1000 };
    const r = panic(s, { type: 'panic', kind: 'flare' });
    if (!r.ok) throw new Error(r.error);
    expect([...r.state.battle!.fled].sort()).toEqual([2, 4, 5]);
    expect(r.state.battle!.shots).toEqual([]);
    expect(battleStep(r.state).battle!.fled).toEqual([]);
  });

  it('old saves without fled load with fled = []', () => {
    const s = battleWith(newGame(1), [alien(1, 'grunt', 3, 5)]);
    const legacy: Partial<typeof s.battle> = { ...s.battle! };
    delete legacy.fled;
    const loaded = deserialize(serialize({ ...s, battle: legacy } as unknown as GameState));
    if (!('state' in loaded)) throw new Error('load failed');
    expect(loaded.state.battle!.fled).toEqual([]);
  });
});
