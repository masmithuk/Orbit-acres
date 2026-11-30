import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { battleStep } from '../../src/core/battle';
import { config } from '../../src/core/config';
import { tileAt, withTile } from '../../src/core/farm';
import { applyAutoRepair } from '../../src/core/tech';
import { levelOf, maxHp, towerStats } from '../../src/core/structures';
import type { GameState, Structure } from '../../src/core/state';

const withTower = (structure: Structure, cash = 1000): GameState =>
  withTile({ ...newGame(1), cash }, 6, 6, { kind: 'structure', structure });

const up = (s: GameState) => apply(s, { type: 'upgrade', x: 6, y: 6 });

describe('tower upgrades', () => {
  it('levelOf defaults to 1 for missing/bad levels', () => {
    expect(levelOf({})).toBe(1);
    expect(levelOf({ level: 0 })).toBe(1);
    expect(levelOf({ level: 2.5 })).toBe(1);
    expect(levelOf({ level: 3 })).toBe(3);
  });

  it('towerStats adds level bonuses and Turret Mk2', () => {
    const s = newGame(1);
    const [l2, l3] = config.towerLevels.turret!;
    expect(towerStats(s, 'turret', 1)).toMatchObject({ dmg: 6, range: 3, maxHp: 40, nextCost: l2!.cost, maxLevel: 3 });
    expect(towerStats(s, 'turret', 3)).toMatchObject({ dmg: 6 + l2!.dmg + l3!.dmg, range: 3 + l3!.range, nextCost: null });
    expect(towerStats({ ...s, tech: ['turretMk2'] }, 'turret', 2)?.dmg).toBe((6 + l2!.dmg) * 1.5);
    expect(towerStats(s, 'fence', 1)).toBeNull();
  });

  it('upgrade spends cash, raises level and adds the hp gain', () => {
    const r = up(withTower({ type: 'turret', hp: 30 }));
    if (!r.ok) throw new Error(r.error);
    const s = tileAt(r.state.map, 6, 6)!.structure!;
    expect(s.level).toBe(2);
    expect(s.hp).toBe(30 + config.towerLevels.turret![0]!.hp);
    expect(r.state.cash).toBe(1000 - config.towerLevels.turret![0]!.cost);
    expect(maxHp(r.state, 'turret', 2)).toBe(40 + config.towerLevels.turret![0]!.hp);
  });

  it('refuses max level, no cash, non-towers, battles', () => {
    const err = (s: GameState) => { const r = up(s); return r.ok ? null : r.error; };
    expect(err(withTower({ type: 'turret', hp: 40, level: 3 }))).toBe('Max level');
    expect(err(withTower({ type: 'turret', hp: 40 }, 10))).toBe('Not enough cash');
    expect(err(withTower({ type: 'fence', hp: 30 }))).toBe('Cannot upgrade that');
    const s = withTower({ type: 'drone', hp: 20 });
    expect(err({ ...s, battle: { ...({} as NonNullable<GameState['battle']>), done: false } })).toBe('Battle in progress');
  });

  it('upgraded turret hits harder in battle', () => {
    const dmgDone = (level: number) => {
      let s = withTower({ type: 'turret', hp: 40, level });
      s = {
        ...s,
        battle: {
          step: 0, aliens: [{ id: 1, type: 'raider', x: 6, y: 8, hp: 100, path: [] }], used: { flare: false, neighbour: false },
          losses: { cropsEaten: 0, structuresLost: [], goodsLost: 0, cause: [] }, done: false, farmer: { x: 0, y: 0 },
          neighbourStepsLeft: 0, tally: { spawned: {}, events: [] }, shots: [], fled: [],
        },
      };
      const after = battleStep(s);
      return after.battle!.shots.filter((x) => x.kind === 'turret').length && 100 - (after.battle!.aliens[0]?.hp ?? 0);
    };
    expect(dmgDone(1)).toBe(6);
    expect(dmgDone(2)).toBe(6 + config.towerLevels.turret![0]!.dmg);
  });

  it('auto repair caps at the levelled max hp', () => {
    let s = withTower({ type: 'turret', hp: 54, level: 2 });
    s = { ...s, tech: ['autoRepair'] };
    expect(tileAt(applyAutoRepair(s).map, 6, 6)?.structure?.hp).toBe(maxHp(s, 'turret', 2));
  });

  it('demolish refunds half the kit and half the upgrades', () => {
    const s = withTower({ type: 'turret', hp: 40, level: 2 }, 0);
    const r = apply(s, { type: 'demolish', x: 6, y: 6 });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.cash).toBe((config.market.basePrices.turretKit + config.towerLevels.turret![0]!.cost) * 0.5);
  });
});
