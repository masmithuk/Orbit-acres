import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { apply } from '../../src/core/apply';
import { config } from '../../src/core/config';
import { tileAt, withTile } from '../../src/core/farm';
import { startBattle, battleStep, resolveBattle } from '../../src/core/battle';
import type { Alien, AlienType, BattleState, GameState, StructureType } from '../../src/core/state';

const crop = (s: GameState, x: number, y: number): GameState =>
  withTile(s, x, y, { kind: 'plot', crop: { id: 'spudroot', growth: 0, ready: false, daysReady: 0 } });
const struct = (s: GameState, x: number, y: number, type: StructureType): GameState =>
  withTile(s, x, y, { kind: 'structure', structure: { type, hp: config.structures[type].hp } });
const wave = (s: GameState, aliens: { type: AlienType; count: number }[]): GameState => ({
  ...s,
  nextWave: { ...s.nextWave, aliens },
});
const battle = (s: GameState): BattleState => {
  if (!s.battle) throw new Error('no battle');
  return s.battle;
};
const alien = (id: number, type: AlienType, x: number, y: number): Alien => ({
  id,
  type,
  x,
  y,
  hp: config.aliens[type].hp,
  path: [],
});
/** Starts a battle and replaces the spawned aliens with the given ones. */
const withAliens = (s: GameState, aliens: Alien[]): GameState => {
  const b = startBattle(wave(s, [{ type: 'grunt', count: 1 }]));
  return { ...b, battle: { ...battle(b), aliens } };
};
const ok = (r: ReturnType<typeof apply>): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const cropCount = (s: GameState) => s.map.tiles.filter((t) => t.kind === 'plot').length;

/** Four crops in the start area (cleared tiles other than farmhouse/silo). */
const farmWithCrops = (seed = 1): GameState => {
  let s = newGame(seed);
  for (const [x, y] of [
    [6, 6],
    [9, 6],
    [6, 9],
    [9, 9],
  ] as const)
    s = crop(s, x, y);
  return s;
};

describe('battle config', () => {
  it('has the brief values', () => {
    expect(config.aliens.grunt).toMatchObject({ hp: 12, speed: 1, dmg: 4, flies: false });
    expect(config.aliens.flyer).toMatchObject({ hp: 8, speed: 1, dmg: 3, flies: true });
    expect(config.aliens.raider).toMatchObject({ hp: 15, speed: 1, dmg: 6, flies: false });
    expect(config.battle.maxSteps).toBe(120);
    expect(config.battle.flare).toEqual({ cost: 30, count: 3 });
    expect(config.battle.neighbour).toEqual({ cost: 60, steps: 20 });
    expect(config.battle.farmer).toEqual({ dmg: 2, reach: 1 });
  });
});

describe('startBattle', () => {
  it('spawns the wave on distinct non-structure edge tiles with ids 1..n', () => {
    const s = startBattle(wave(newGame(3), [
      { type: 'grunt', count: 3 },
      { type: 'flyer', count: 2 },
    ]));
    const b = battle(s);
    expect(b.step).toBe(0);
    expect(b.done).toBe(false);
    expect(b.aliens.map((a) => a.id)).toEqual([1, 2, 3, 4, 5]);
    expect(b.aliens.map((a) => a.type)).toEqual(['grunt', 'grunt', 'grunt', 'flyer', 'flyer']);
    const { w, h } = s.map;
    for (const a of b.aliens) {
      expect(a.x === 0 || a.y === 0 || a.x === w - 1 || a.y === h - 1).toBe(true);
      expect(tileAt(s.map, a.x, a.y)?.kind).not.toBe('structure');
      expect(a.hp).toBe(config.aliens[a.type].hp);
    }
    expect(new Set(b.aliens.map((a) => `${a.x},${a.y}`)).size).toBe(5);
    expect(b.farmer).toEqual(config.farmhouse);
    expect(b.used).toEqual({ flare: false, neighbour: false });
    expect(b.neighbourStepsLeft).toBe(0);
    expect(b.losses).toEqual({ cropsEaten: 0, structuresLost: [], goodsLost: 0, cause: [] });
    expect(s.rng).not.toBe(newGame(3).rng);
  });
  it('does not mutate input', () => {
    const s = wave(newGame(3), [{ type: 'grunt', count: 3 }]);
    const before = JSON.stringify(s);
    battleStep(startBattle(s));
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('battle', () => {
  it('with no defences, 3 grunts eat crops', () => {
    const s = resolveBattle(startBattle(wave(farmWithCrops(), [{ type: 'grunt', count: 3 }])));
    const b = battle(s);
    expect(b.done).toBe(true);
    expect(b.losses.cropsEaten).toBeGreaterThan(0);
    expect(cropCount(s)).toBe(4 - b.losses.cropsEaten);
    expect(b.losses.cause).toContain(`${b.losses.cropsEaten} crops eaten (grunts)`);
  });

  it('a turret ring kills 3 grunts with 0 crops eaten', () => {
    let s = farmWithCrops();
    for (const [x, y] of [
      [5, 5],
      [10, 5],
      [5, 10],
      [10, 10],
      [7, 4],
      [4, 8],
      [11, 7],
      [8, 11],
    ] as const)
      s = struct(s, x, y, 'turret');
    s = resolveBattle(startBattle(wave(s, [{ type: 'grunt', count: 3 }])));
    const b = battle(s);
    expect(b.done).toBe(true);
    expect(b.aliens).toEqual([]);
    expect(b.step).toBeLessThan(config.battle.maxSteps);
    expect(b.losses.cropsEaten).toBe(0);
    expect(b.losses.structuresLost).toEqual([]);
    expect(b.losses.cause).toEqual([]);
    expect(cropCount(s)).toBe(4);
  });

  it('flyers ignore fences: they eat a fenced crop and leave fences intact', () => {
    let s = newGame(1);
    s = crop(s, 2, 2);
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) if (x !== 2 || y !== 2) s = struct(s, x, y, 'fence');
    s = withAliens(s, [alien(1, 'flyer', 0, 0)]);
    s = resolveBattle(s);
    const b = battle(s);
    expect(b.losses.cropsEaten).toBeGreaterThanOrEqual(1);
    expect(tileAt(s.map, 2, 2)?.kind).toBe('cleared');
    for (const t of s.map.tiles) if (t.structure?.type === 'fence') expect(t.structure.hp).toBe(30);
  });

  it('turrets hit flyers at half damage; drones at full', () => {
    const turret = battleStep(withAliens(struct(newGame(1), 1, 1, 'turret'), [alien(1, 'flyer', 0, 0)]));
    expect(battle(turret).aliens[0]?.hp).toBe(8 - 3);
    const drone = battleStep(withAliens(struct(newGame(1), 1, 1, 'drone'), [alien(1, 'flyer', 0, 0)]));
    expect(battle(drone).aliens[0]?.hp).toBe(8 - 4);
  });

  it('drones do not hurt ground aliens; turrets do', () => {
    const drone = battleStep(withAliens(struct(newGame(1), 1, 1, 'drone'), [alien(1, 'grunt', 0, 0)]));
    expect(battle(drone).aliens[0]?.hp).toBe(12);
    const turret = battleStep(withAliens(struct(newGame(1), 1, 1, 'turret'), [alien(1, 'grunt', 0, 0)]));
    expect(battle(turret).aliens[0]?.hp).toBe(12 - 6);
  });

  it('the farmer hurts an adjacent flyer', () => {
    // Flyer next to the farmhouse (farmer's start); it moves onto the farmhouse, farmer hits it.
    const s = battleStep(withAliens(newGame(1), [alien(1, 'flyer', 7, 6)]));
    expect(battle(s).aliens[0]?.hp).toBe(8 - 2);
  });

  it('the farmer walks toward the nearest alien', () => {
    const s = battleStep(withAliens(newGame(1), [alien(1, 'grunt', 7, 0)]));
    expect(battle(s).farmer).toEqual({ x: 7, y: 6 });
  });

  it('a raider damages the only silo, and losing it keeps only the house cap', () => {
    let s = newGame(1);
    s = { ...s, silo: { 'seed:spudroot': 4, spudroot: 19 } };
    s = startBattle(wave(s, [{ type: 'raider', count: 3 }]));
    let sawDamage = false;
    while (!battle(s).done) {
      s = battleStep(s);
      const silo = tileAt(s.map, 8, 7);
      if (silo?.structure?.type === 'silo' && silo.structure.hp < 60) sawDamage = true;
    }
    const b = battle(s);
    expect(sawDamage).toBe(true);
    expect(b.losses.structuresLost).toContain('silo');
    expect(tileAt(s.map, 8, 7)?.kind).toBe('cleared');
    // 23 units: spudroot (crop) removed first, 13 of 19 gone; seeds kept.
    expect(s.silo).toEqual({ 'seed:spudroot': 4, spudroot: 6 });
    expect(b.losses.goodsLost).toBe(13);
    expect(b.losses.cause).toContain('Silo destroyed by raiders: 13 goods lost');
  });

  it('cause line reports units actually kept when fewer than the house cap are held', () => {
    let s = newGame(1);
    s = { ...s, silo: { spudroot: 3 } };
    s = startBattle(wave(s, [{ type: 'raider', count: 3 }]));
    while (!battle(s).done) s = battleStep(s);
    expect(battle(s).losses.cause).toContain('Silo destroyed by raiders: 0 goods lost');
    expect(battle(s).tally.events.find((e) => e.kind === 'silo')?.goodsKept).toBe(3);
  });

  it('silo destruction removes crops first (config order), then other goods by key order', () => {
    let s = newGame(1);
    s = { ...s, silo: { fencePart: 5, turretKit: 5, glowgrain: 3, spudroot: 4 } };
    s = startBattle(wave(s, [{ type: 'raider', count: 3 }]));
    while (!battle(s).done) s = battleStep(s);
    // 17 units, house keeps 10: both crops go first (4 + 3 = 7), which already gets down to 10,
    // so the fence parts and turret kits are untouched.
    expect(s.silo).toEqual({ fencePart: 5, turretKit: 5 });
    expect(battle(s).losses.goodsLost).toBe(7);
  });

  it('a fully walled farm: grunts chew a fence and never freeze', () => {
    let s = farmWithCrops();
    for (let i = 4; i <= 11; i++) {
      for (const [x, y] of [
        [i, 4],
        [i, 11],
        [4, i],
        [11, i],
      ] as const)
        if (tileAt(s.map, x, y)?.kind !== 'structure') s = struct(s, x, y, 'fence');
    }
    s = startBattle(wave(s, [{ type: 'grunt', count: 3 }]));
    let last = -1;
    while (!battle(s).done) {
      s = battleStep(s);
      expect(battle(s).step).toBeGreaterThan(last);
      last = battle(s).step;
    }
    const b = battle(s);
    expect(b.step).toBeLessThanOrEqual(config.battle.maxSteps);
    const chewed = s.map.tiles.some((t) => t.structure?.type === 'fence' && t.structure.hp < 30);
    expect(chewed || b.losses.structuresLost.includes('fence')).toBe(true);
    expect(b.losses.cropsEaten).toBeGreaterThan(0);
  });

  it('the battle ends at max steps and remaining aliens leave', () => {
    // An effectively immortal grunt boxed into a corner by turrets it cannot path through.
    let s = newGame(1);
    s = struct(s, 1, 0, 'turret');
    s = struct(s, 0, 1, 'turret');
    s = withAliens(s, [{ ...alien(1, 'grunt', 0, 0), hp: 1e9 }]);
    s = resolveBattle(s);
    expect(battle(s).step).toBe(config.battle.maxSteps);
    expect(battle(s).aliens).toEqual([]);
    expect(battle(s).done).toBe(true);
  });

  it('farmhouse destroyed → lost', () => {
    const s = resolveBattle(startBattle(wave(newGame(1), [{ type: 'grunt', count: 8 }])));
    const b = battle(s);
    expect(b.done).toBe(true);
    expect(s.status).toBe('lost');
    expect(s.lostReason).toBe('farmhouse');
    expect(b.losses.structuresLost).toContain('farmhouse');
    expect(tileAt(s.map, 7, 7)?.kind).toBe('cleared');
    expect(b.losses.cause.some((c) => c.startsWith('Farmhouse destroyed by'))).toBe(true);
  });

  it('losses.cause has "2 flyers, no drones" when flyers cause a loss and no drone exists', () => {
    const s = resolveBattle(startBattle(wave(farmWithCrops(), [{ type: 'flyer', count: 2 }])));
    const b = battle(s);
    expect(b.losses.cropsEaten).toBeGreaterThan(0);
    expect(b.losses.cause).toContain('2 flyers, no drones');
    expect(b.losses.cause).toContain(`${b.losses.cropsEaten} crops eaten (flyers)`);
  });

  it('same seed → identical result', () => {
    const run = (seed: number) =>
      resolveBattle(
        startBattle(wave(farmWithCrops(seed), [
          { type: 'grunt', count: 4 },
          { type: 'flyer', count: 2 },
          { type: 'raider', count: 1 },
        ])),
      );
    expect(run(42)).toEqual(run(42));
  });
});

describe('panic', () => {
  const inBattle = () =>
    startBattle(wave(newGame(1), [
      { type: 'grunt', count: 4 },
      { type: 'flyer', count: 1 },
    ]));

  it('flare is usable once and deducts 30', () => {
    const s = inBattle();
    const fh = config.farmhouse;
    const dist = (a: Alien) => Math.abs(a.x - fh.x) + Math.abs(a.y - fh.y);
    const sorted = [...battle(s).aliens].sort((a, b) => dist(a) - dist(b) || a.id - b.id);
    const once = ok(apply(s, { type: 'panic', kind: 'flare' }));
    expect(once.cash).toBe(s.cash - 30);
    expect(battle(once).used.flare).toBe(true);
    expect(battle(once).aliens.map((a) => a.id)).toEqual(
      sorted
        .slice(3)
        .map((a) => a.id)
        .sort((a, b) => a - b),
    );
    expect(apply(once, { type: 'panic', kind: 'flare' }).ok).toBe(false);
    expect(battle(s).used.flare).toBe(false);
  });

  it('panic fails without a battle, after it is done, or without cash', () => {
    expect(apply(newGame(1), { type: 'panic', kind: 'flare' }).ok).toBe(false);
    const s = inBattle();
    expect(apply({ ...s, cash: 29 }, { type: 'panic', kind: 'flare' }).ok).toBe(false);
    expect(apply({ ...s, cash: 59 }, { type: 'panic', kind: 'neighbour' }).ok).toBe(false);
    const done = { ...s, battle: { ...battle(s), done: true } };
    expect(apply(done, { type: 'panic', kind: 'flare' }).ok).toBe(false);
  });

  it('neighbour costs 60, lasts 20 steps and hits flyers from the farmhouse', () => {
    const start = withAliens(newGame(1), [alien(1, 'flyer', 7, 3)]);
    // Park the farmer far away so only the neighbour turret can hit.
    const s = { ...start, battle: { ...battle(start), farmer: { x: 0, y: 15 } } };
    const n = ok(apply(s, { type: 'panic', kind: 'neighbour' }));
    expect(n.cash).toBe(s.cash - 60);
    expect(battle(n).neighbourStepsLeft).toBe(20);
    expect(battle(n).used.neighbour).toBe(true);
    expect(apply(n, { type: 'panic', kind: 'neighbour' }).ok).toBe(false);
    const stepped = battleStep(n);
    expect(battle(stepped).neighbourStepsLeft).toBe(19);
    // Flyer at distance 4 is out of turret range 3 at fire time.
    expect(battle(stepped).aliens[0]?.hp).toBe(8);
    const twice = battleStep(stepped);
    expect(battle(twice).aliens[0]?.hp).toBe(8 - 6);
  });
});

describe('UAT10 bug: every map-edge tile walled', () => {
  const walledEdge = (s: GameState, type: StructureType = 'fence'): GameState => {
    const { w, h } = s.map;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) if (x === 0 || y === 0 || x === w - 1 || y === h - 1) s = struct(s, x, y, type);
    return s;
  };
  const onMap = (s: GameState, a: Alien) =>
    Number.isInteger(a.x) && Number.isInteger(a.y) && a.x >= 0 && a.y >= 0 && a.x < s.map.w && a.y < s.map.h;

  it('startBattle spawns every alien on a real edge tile (breach spawn) and resolveBattle does not throw', () => {
    const s = startBattle(wave(walledEdge(farmWithCrops()), [
      { type: 'grunt', count: 3 },
      { type: 'flyer', count: 1 },
      { type: 'raider', count: 1 },
    ]));
    const b = battle(s);
    expect(b.aliens).toHaveLength(5);
    for (const a of b.aliens) {
      expect(onMap(s, a)).toBe(true);
      expect(tileAt(s.map, a.x, a.y)?.structure?.type).toBe('fence');
    }
    expect(() => resolveBattle(s)).not.toThrow();
    expect(battle(resolveBattle(s)).done).toBe(true);
  });

  it('a breach grunt attacks the fence it spawned on until it falls, then paths normally', () => {
    let s = withAliens(walledEdge(farmWithCrops()), [alien(1, 'grunt', 0, 5)]);
    const fenceHp = () => tileAt(s.map, 0, 5)?.structure?.hp;
    s = battleStep(s);
    expect(fenceHp()).toBe(30 - config.aliens.grunt.dmg);
    expect(battle(s).aliens[0]).toMatchObject({ x: 0, y: 5 });
    while (tileAt(s.map, 0, 5)?.kind === 'structure') s = battleStep(s);
    expect(battle(s).losses.structuresLost).toContain('fence');
    s = battleStep(s);
    expect(battle(s).aliens[0]).toMatchObject({ x: 1, y: 5 });
  });

  it('a breach flyer does not attack its spawn structure, it just flies', () => {
    let s = withAliens(walledEdge(farmWithCrops()), [alien(1, 'flyer', 0, 5)]);
    s = battleStep(s);
    expect(tileAt(s.map, 0, 5)?.structure?.hp).toBe(30);
    expect(battle(s).aliens[0]).not.toMatchObject({ x: 0, y: 5 });
  });

  it('prefers free edge tiles over breach tiles', () => {
    let s = walledEdge(newGame(2));
    s = withTile(s, 0, 3, { kind: 'wild' });
    const b = battle(startBattle(wave(s, [{ type: 'grunt', count: 3 }])));
    expect(b.aliens.map((a) => [a.x, a.y])).toEqual([[0, 3], [0, 3], [0, 3]]);
  });

  it('no free or breachable edge tile: nothing spawns and the battle ends cleanly as repelled', () => {
    const s = startBattle(wave(walledEdge(newGame(1), 'silo'), [{ type: 'raider', count: 4 }]));
    expect(battle(s).aliens).toEqual([]);
    const r = resolveBattle(s);
    expect(battle(r).done).toBe(true);
    expect(battle(r).losses).toEqual({ cropsEaten: 0, structuresLost: [], goodsLost: 0, cause: [] });
    expect(r.status).toBe('playing');
  });

  it('resolveBattle never throws: fully walled edge, fully walled farm, zero aliens', () => {
    const mixed = [
      { type: 'grunt' as const, count: 4 },
      { type: 'flyer' as const, count: 2 },
      { type: 'raider' as const, count: 2 },
    ];
    let farm = farmWithCrops(5);
    for (let i = 4; i <= 11; i++)
      for (const [x, y] of [[i, 4], [i, 11], [4, i], [11, i]] as const)
        if (tileAt(farm.map, x, y)?.kind !== 'structure') farm = struct(farm, x, y, 'fence');
    const cases: GameState[] = [
      wave(walledEdge(farmWithCrops(4)), mixed),
      wave(walledEdge(farmWithCrops(4), 'turret'), mixed),
      wave(farm, mixed),
      wave(walledEdge(farm), mixed),
      wave(farmWithCrops(6), []),
      wave(walledEdge(farmWithCrops(6)), []),
    ];
    for (const c of cases) {
      let r: GameState | undefined;
      expect(() => { r = resolveBattle(startBattle(c)); }).not.toThrow();
      expect(r && battle(r).done).toBe(true);
    }
  });
});

describe('flyers leave after eating', () => {
  it('a flyer leaves once it has eaten eatsThenLeaves crops', () => {
    let s = crop(crop(newGame(1), 2, 2), 3, 3);
    s = withAliens(s, [{ ...alien(1, 'flyer', 2, 2), ate: 1 }]);
    const n = battleStep(s);
    expect(battle(n).losses.cropsEaten).toBe(1);
    expect(battle(n).aliens).toEqual([]);
    expect(battle(n).fled).toEqual([1]);
    expect(cropCount(n)).toBe(cropCount(s) - 1);
  });
  it('a hungry flyer stays after its first crop', () => {
    const s = withAliens(crop(crop(newGame(1), 2, 2), 3, 3), [alien(1, 'flyer', 2, 2)]);
    expect(battle(battleStep(s)).aliens[0]?.ate).toBe(1);
  });
});
