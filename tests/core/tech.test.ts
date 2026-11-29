import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { growCrops, tileAt, withTile } from '../../src/core/farm';
import { buyPrice, forecastTrend, sellPrice } from '../../src/core/market';
import { siloCapacity } from '../../src/core/storage';
import { startBattle, battleStep } from '../../src/core/battle';
import { applyAutoRepair, hasTech, techModifiers } from '../../src/core/tech';
import type { GameState, TechId } from '../../src/core/state';

const withTech = (s: GameState, ...tech: TechId[]): GameState => ({ ...s, tech });
const ok = (r: ReturnType<typeof apply>): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('config.tech', () => {
  it('has the 12 nodes', () => {
    expect(Object.keys(config.tech).sort()).toEqual(
      ['betterSeeds', 'irrigation', 'exoticCrops', 'landSurvey', 'reinforcedFence', 'turretMk2', 'drones',
        'autoRepair', 'forecast', 'biggerSilo', 'lowFees', 'ticketLicence'].sort(),
    );
    expect(config.tech.irrigation.requires).toEqual(['betterSeeds']);
    expect(config.tech.ticketLicence.cost).toBe(1000);
    expect(config.ticketPrice).toBe(5000);
  });
});

describe('research', () => {
  it('deducts cost and records the tech', () => {
    const s = { ...newGame(1), cash: 1000 };
    const t = ok(apply(s, { type: 'research', tech: 'betterSeeds' }));
    expect(t.cash).toBe(850);
    expect(hasTech(t, 'betterSeeds')).toBe(true);
    expect(s.tech).toEqual([]);
  });
  it('fails on missing prereq, cash, repeat, unknown', () => {
    const s = { ...newGame(1), cash: 1000 };
    expect(apply(s, { type: 'research', tech: 'irrigation' }).ok).toBe(false);
    expect(apply({ ...s, cash: 100 }, { type: 'research', tech: 'betterSeeds' }).ok).toBe(false);
    expect(apply(withTech(s, 'betterSeeds'), { type: 'research', tech: 'betterSeeds' }).ok).toBe(false);
    expect(apply(s, { type: 'research', tech: 'nope' }).ok).toBe(false);
  });
  it('works with prereq owned', () => {
    const s = withTech({ ...newGame(1), cash: 1000 }, 'betterSeeds');
    expect(ok(apply(s, { type: 'research', tech: 'irrigation' })).cash).toBe(700);
  });
});

describe('techModifiers', () => {
  it('defaults', () => {
    expect(techModifiers(newGame(1))).toEqual({
      yieldBonus: 0, growDaysDelta: 0, clearCostMult: 1, fenceHpMult: 1, turretDmgMult: 1,
      spreadMult: 1, siloBonus: 0, autoRepair: false, forecast: false, drones: false, voidmelon: false,
    });
  });
  it('betterSeeds: +1 yield at harvest', () => {
    const ready = withTile(newGame(1), 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 3, ready: true, daysReady: 0 } });
    const base = ok(apply(ready, { type: 'harvest', x: 6, y: 6 }));
    const t = ok(apply(withTech(ready, 'betterSeeds'), { type: 'harvest', x: 6, y: 6 }));
    expect(t.silo.spudroot).toBe((base.silo.spudroot ?? 0) + 1);
  });
  it('irrigation: grows 1 day faster', () => {
    let s = withTech(ok(apply(newGame(1), { type: 'plant', x: 6, y: 6, crop: 'spudroot' })), 'betterSeeds', 'irrigation');
    for (let i = 0; i < config.crops.spudroot.growDays - 1; i++) s = growCrops(s).state;
    expect(tileAt(s.map, 6, 6)?.crop?.ready).toBe(true);
  });
  it('irrigation never goes below 2 days', () => {
    const cfg = config.crops.spudroot;
    const orig = cfg.growDays;
    cfg.growDays = 2;
    try {
      let s = withTech(withTile(newGame(1), 6, 6, { kind: 'plot', crop: { id: 'spudroot', growth: 0, ready: false, daysReady: 0 } }), 'betterSeeds', 'irrigation');
      s = growCrops(s).state;
      expect(tileAt(s.map, 6, 6)?.crop?.ready).toBe(false);
      s = growCrops(s).state;
      expect(tileAt(s.map, 6, 6)?.crop?.ready).toBe(true);
    } finally {
      cfg.growDays = orig;
    }
  });
  it('exoticCrops unlocks voidmelon', () => {
    const s = newGame(1);
    s.silo['seed:voidmelon'] = 1;
    expect(apply(s, { type: 'plant', x: 6, y: 6, crop: 'voidmelon' }).ok).toBe(false);
    expect(apply(withTech(s, 'exoticCrops'), { type: 'plant', x: 6, y: 6, crop: 'voidmelon' }).ok).toBe(true);
  });
  it('landSurvey halves clear cost', () => {
    const s = newGame(1);
    expect(ok(apply(s, { type: 'clear', x: 1, y: 1 })).cash).toBe(s.cash - 20);
    expect(ok(apply(withTech(s, 'landSurvey'), { type: 'clear', x: 1, y: 1 })).cash).toBe(s.cash - 10);
  });
  it('reinforcedFence doubles fence hp (not turret)', () => {
    const s = { ...newGame(1), silo: { fencePart: 1, turretKit: 1 } };
    const t = withTech(s, 'reinforcedFence');
    expect(tileAt(ok(apply(t, { type: 'build', x: 6, y: 6, structure: 'fence' })).map, 6, 6)?.structure?.hp).toBe(60);
    expect(tileAt(ok(apply(t, { type: 'build', x: 6, y: 6, structure: 'turret' })).map, 6, 6)?.structure?.hp).toBe(40);
  });
  it('turretMk2 raises turret dmg by 50% (battle fire)', () => {
    const run = (tech: TechId[]) => {
      let s = withTech(newGame(1), ...tech);
      s = withTile(s, 1, 1, { kind: 'structure', structure: { type: 'turret', hp: 40 } });
      const b = startBattle({ ...s, nextWave: { ...s.nextWave, aliens: [{ type: 'grunt', count: 1 }] } });
      const al = { id: 1, type: 'grunt' as const, x: 0, y: 0, hp: 100, path: [] };
      const out = battleStep({ ...b, battle: { ...(b.battle as NonNullable<typeof b.battle>), aliens: [al] } });
      return out.battle?.aliens[0]?.hp;
    };
    expect(run([])).toBe(94);
    expect(run(['reinforcedFence', 'turretMk2'])).toBe(91);
  });
  it('drones gate drone build', () => {
    const s = { ...newGame(1), silo: { droneKit: 1 } };
    expect(apply(s, { type: 'build', x: 6, y: 6, structure: 'drone' }).ok).toBe(false);
    expect(apply(withTech(s, 'drones'), { type: 'build', x: 6, y: 6, structure: 'drone' }).ok).toBe(true);
  });
  it('biggerSilo +100', () => {
    expect(siloCapacity(withTech(newGame(1), 'biggerSilo'))).toBe(210);
  });
  it('lowFees shrinks spread by a third', () => {
    const s = newGame(1);
    const p = s.markets.local.prices.spudroot;
    const t = withTech(s, 'forecast', 'lowFees');
    expect(buyPrice(s, 'spudroot')).toBeCloseTo(p * 1.075);
    expect(buyPrice(t, 'spudroot')).toBeCloseTo(p * 1.05);
    expect(sellPrice(t, 'spudroot')).toBeCloseTo(p * 0.95);
  });
  it('autoRepair heals 25% of max, capped; no-op without tech', () => {
    let s = newGame(1);
    s = withTile(s, 6, 6, { kind: 'structure', structure: { type: 'fence', hp: 10 } });
    s = withTile(s, 9, 9, { kind: 'structure', structure: { type: 'turret', hp: 38 } });
    expect(applyAutoRepair(s)).toBe(s);
    const r = applyAutoRepair(withTech(s, 'betterSeeds', 'autoRepair'));
    expect(tileAt(r.map, 6, 6)?.structure?.hp).toBe(17.5);
    expect(tileAt(r.map, 9, 9)?.structure?.hp).toBe(40);
    const f = applyAutoRepair(withTech(s, 'reinforcedFence', 'autoRepair'));
    expect(tileAt(f.map, 6, 6)?.structure?.hp).toBe(25);
  });
  it('forecast trend is pure and compares next-day price', () => {
    const s = withTech(newGame(3), 'forecast');
    const before = JSON.stringify(s);
    const t = forecastTrend(s, 'spudroot');
    expect(['up', 'down', 'flat']).toContain(t);
    expect(JSON.stringify(s)).toBe(before);
    const hi = { ...s, markets: { local: { ...s.markets.local, prices: { ...s.markets.local.prices, spudroot: 100 } } } };
    expect(forecastTrend(hi, 'spudroot')).toBe('down');
    const same = (() => {
      const orig = config.market.meanRevert;
      const vol = config.market.volatility;
      const chance = config.market.shockChancePerDay;
      config.market.meanRevert = 0;
      config.market.volatility = 0;
      config.market.shockChancePerDay = 0;
      try {
        return forecastTrend(s, 'spudroot');
      } finally {
        config.market.meanRevert = orig;
        config.market.volatility = vol;
        config.market.shockChancePerDay = chance;
      }
    })();
    expect(same).toBe('flat');
    const lo = { ...s, markets: { local: { ...s.markets.local, prices: { ...s.markets.local.prices, spudroot: 1.2 } } } };
    expect(forecastTrend(lo, 'spudroot')).toBe('up');
  });
});

describe('buyTicket', () => {
  it('fails without licence or cash; wins with both', () => {
    const s = { ...newGame(1), cash: 6000 };
    expect(apply(s, { type: 'buyTicket' }).ok).toBe(false);
    const lic = withTech(s, 'ticketLicence');
    expect(apply({ ...lic, cash: 4999 }, { type: 'buyTicket' }).ok).toBe(false);
    const w = ok(apply(lic, { type: 'buyTicket' }));
    expect(w.status).toBe('won');
    expect(w.cash).toBe(1000);
    expect(s.status).toBe('playing');
  });
});
