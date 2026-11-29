import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { tileAt, withTile } from '../../src/core/farm';
import { siloCapacity } from '../../src/core/storage';
import type { GameState } from '../../src/core/state';

const damaged = (hp: number, kits = 2): GameState => {
  const s = newGame(1);
  return withTile({ ...s, silo: { ...s.silo, repairKit: kits } }, 7, 7, { kind: 'structure', structure: { type: 'farmhouse', hp } });
};

describe('repair', () => {
  it('config', () => expect(config.repair.hpPerKit).toBe(25));
  it('consumes one kit and heals hpPerKit', () => {
    const s = damaged(50);
    const r = apply(s, { type: 'repair', x: 7, y: 7 });
    if (!r.ok) throw new Error(r.error);
    expect(tileAt(r.state.map, 7, 7)?.structure?.hp).toBe(75);
    expect(r.state.silo.repairKit).toBe(1);
    expect(tileAt(s.map, 7, 7)?.structure?.hp).toBe(50);
  });
  it('caps at max hp', () => {
    const r = apply(damaged(90), { type: 'repair', x: 7, y: 7 });
    if (!r.ok) throw new Error(r.error);
    expect(tileAt(r.state.map, 7, 7)?.structure?.hp).toBe(100);
  });
  it('fence max includes fenceHpMult', () => {
    let s = damaged(1);
    s = { ...s, tech: ['reinforcedFence'] };
    s = withTile(s, 6, 6, { kind: 'structure', structure: { type: 'fence', hp: 30 } });
    const r = apply(s, { type: 'repair', x: 6, y: 6 });
    if (!r.ok) throw new Error(r.error);
    expect(tileAt(r.state.map, 6, 6)?.structure?.hp).toBe(55);
  });
  it('fails when undamaged, without kit, in battle, or with no structure', () => {
    const err = (s: GameState, x = 7, y = 7) => {
      const r = apply(s, { type: 'repair', x, y });
      return r.ok ? null : r.error;
    };
    expect(err(damaged(100))).toBe('Not damaged');
    expect(err(damaged(50, 0))).toBe('No repair kit');
    const b = newGame(1);
    const inBattle = { ...damaged(50), battle: { ...(b as GameState).battle, done: false } as unknown as GameState['battle'] };
    expect(err(inBattle)).toBe('Battle in progress');
    expect(err(damaged(50), 6, 6)).toBe('Not damaged');
  });
});

describe('silo rebuild', () => {
  const noSilo = (kits = 1): GameState => {
    const s = withTile(newGame(1), 8, 7, { kind: 'cleared' });
    return { ...s, silo: { ...s.silo, turretKit: kits } };
  };
  it('capacity is 0 with no silo', () => expect(siloCapacity(noSilo())).toBe(0));
  it('rebuilds on a cleared tile for one turretKit', () => {
    const r = apply(noSilo(), { type: 'build', x: 8, y: 7, structure: 'silo' });
    if (!r.ok) throw new Error(r.error);
    expect(tileAt(r.state.map, 8, 7)?.structure).toEqual({ type: 'silo', hp: config.structures.silo.hp });
    expect(r.state.silo.turretKit).toBe(0);
    expect(siloCapacity(r.state)).toBe(100);
  });
  it('fails without a kit, or when a silo already exists', () => {
    expect(apply(noSilo(0), { type: 'build', x: 8, y: 7, structure: 'silo' }).ok).toBe(false);
    const s = { ...newGame(1) };
    expect(apply(s, { type: 'build', x: 6, y: 6, structure: 'silo' }).ok).toBe(false);
  });
});

describe('newGame guidance', () => {
  it('starts with one turret kit and a landing log line', () => {
    const s = newGame(1);
    expect(s.silo.turretKit).toBe(1);
    expect(s.log).toContain('Aliens land on day 6. Tap a cleared tile → Build turret.');
  });
});
