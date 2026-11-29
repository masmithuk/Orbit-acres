import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { tileAt, withTile } from '../../src/core/farm';
import { siloCapacity } from '../../src/core/storage';
import { tick } from '../../src/core/tick';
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

describe('silo rebuild (no silo left)', () => {
  const noSilo = (kits = 1): GameState => {
    const s = withTile(newGame(1), 8, 7, { kind: 'cleared' });
    return { ...s, silo: { ...s.silo, siloKit: kits } };
  };
  it('capacity is just the house (10) with no silo', () => expect(siloCapacity(noSilo())).toBe(10));
  it('a siloKit can be bought with no silo, then rebuilds the silo end-to-end', () => {
    let s: GameState = withTile(newGame(1), 8, 7, { kind: 'cleared' });
    s = { ...s, cash: 1000, silo: {} };
    const bought = apply(s, { type: 'buy', good: 'siloKit', qty: 1, supplier: 'orbital' });
    if (!bought.ok) throw new Error(bought.error);
    expect(bought.state.silo.siloKit).toBeUndefined();
    let landed = bought.state;
    for (let i = 0; i < 3; i++) landed = tick(landed).state;
    expect(landed.silo.siloKit).toBe(1);
    const built = apply(landed, { type: 'build', x: 8, y: 7, structure: 'silo' });
    if (!built.ok) throw new Error(built.error);
    expect(siloCapacity(built.state)).toBe(110);
  });
  it('buying beyond the house cap with no silo fails', () => {
    const s: GameState = { ...noSilo(0), cash: 100000, silo: {} };
    expect(apply(s, { type: 'buy', good: 'fencePart', qty: 11, supplier: 'orbital' })).toEqual({ ok: false, error: 'Silo full' });
  });
  it('rebuilds on a cleared tile for one siloKit', () => {
    const r = apply(noSilo(), { type: 'build', x: 8, y: 7, structure: 'silo' });
    if (!r.ok) throw new Error(r.error);
    expect(tileAt(r.state.map, 8, 7)?.structure).toEqual({ type: 'silo', hp: config.structures.silo.hp });
    expect(r.state.silo.siloKit).toBe(0);
    expect(siloCapacity(r.state)).toBe(110);
  });
  it('fails without a siloKit (a turretKit no longer works)', () => {
    expect(apply(noSilo(0), { type: 'build', x: 8, y: 7, structure: 'silo' }).ok).toBe(false);
    const t = { ...noSilo(0), silo: { turretKit: 1 } };
    expect(apply(t, { type: 'build', x: 8, y: 7, structure: 'silo' }).ok).toBe(false);
  });
});

describe('newGame guidance', () => {
  it('starts with one turret kit and a landing log line', () => {
    const s = newGame(1);
    expect(s.silo.turretKit).toBe(1);
    expect(s.log).toContain('Aliens land on day 6. Buy a turret kit, then tap a cleared ▫️ tile → Build turret.');
  });
});
