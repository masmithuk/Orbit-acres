import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { config } from '../../src/core/config';
import { goodInfo } from '../../src/ui/goodInfo';
import type { GoodId } from '../../src/core/state';

const s0 = newGame(1);
const withTech = (...t: string[]) => ({ ...s0, tech: t });

describe('goodInfo', () => {
  it('every good has non-empty flavour', () => {
    for (const g of Object.keys(config.market.basePrices) as GoodId[]) {
      expect(goodInfo(s0, g).flavour.length).toBeGreaterThan(5);
      expect(goodInfo(s0, g).flavour).toBe(config.display.goodFlavour[g]);
    }
  });
  it('spudroot flavour is the spec example', () => {
    expect(goodInfo(s0, 'spudroot').flavour).toBe('Hardy tuber. Grows anywhere, tastes of nothing.');
    expect(goodInfo(s0, 'turretKit').flavour).toBe('Bolt-together auto-turret. Aliens hate it.');
  });
  it('seed stats from config', () => {
    expect(goodInfo(s0, 'seed:spudroot').stats).toBe('Grows Spudroot in 3 days · yields 4 · sells ~6 each');
    expect(goodInfo(s0, 'seed:starberry').stats).toBe('Grows Starberry in 5 days · yields 3 · sells ~30 each');
  });
  it('seed stats follow irrigation (min 2) and betterSeeds', () => {
    expect(goodInfo(withTech('irrigation'), 'seed:spudroot').stats).toBe('Grows Spudroot in 2 days · yields 4 · sells ~6 each');
    expect(goodInfo(withTech('irrigation'), 'seed:glowgrain').stats).toContain('in 3 days');
    expect(goodInfo(withTech('betterSeeds'), 'seed:spudroot').stats).toContain('yields 5');
    expect(goodInfo(withTech('irrigation', 'betterSeeds'), 'seed:voidmelon').stats).toBe('Grows Voidmelon in 7 days · yields 3 · sells ~120 each · needs Exotic crops research');
  });
  it('voidmelon seed gated until exoticCrops', () => {
    expect(goodInfo(s0, 'seed:voidmelon').stats).toMatch(/ · needs Exotic crops research$/);
    expect(goodInfo(withTech('exoticCrops'), 'seed:voidmelon').stats).not.toContain('needs');
  });
  it('crop stats', () => {
    expect(goodInfo(s0, 'spudroot').stats).toBe('Sells ~6 · spoils 2%/day · alien attraction Low');
    expect(goodInfo(s0, 'starberry').stats).toBe('Sells ~30 · spoils 5%/day · alien attraction Med');
    expect(goodInfo(s0, 'voidmelon').stats).toBe('Sells ~120 · spoils 3%/day · alien attraction High');
  });
  it('fence part hp follows reinforcedFence', () => {
    expect(goodInfo(s0, 'fencePart').stats).toBe('Builds a fence · HP 30 · blocks walkers');
    expect(goodInfo(withTech('reinforcedFence'), 'fencePart').stats).toBe('Builds a fence · HP 60 · blocks walkers');
  });
  it('turret kit damage follows turretMk2', () => {
    expect(goodInfo(s0, 'turretKit').stats).toBe('Builds a turret · range 3 · damage 6 · hits walkers & raiders');
    expect(goodInfo(withTech('turretMk2'), 'turretKit').stats).toBe('Builds a turret · range 3 · damage 9 · hits walkers & raiders');
  });
  it('drone kit, with research gate', () => {
    expect(goodInfo(s0, 'droneKit').stats).toBe('Builds a drone pad · anti-air · hits flyers only · range 4 · damage 4 · needs Drones research');
    expect(goodInfo(withTech('drones'), 'droneKit').stats).toBe('Builds a drone pad · anti-air · hits flyers only · range 4 · damage 4');
  });
  it('silo kit storage follows biggerSilo', () => {
    expect(goodInfo(s0, 'siloKit').stats).toBe('Builds a silo · +100 storage · HP 60');
    expect(goodInfo(withTech('biggerSilo'), 'siloKit').stats).toBe('Builds a silo · +200 storage · HP 60');
  });
  it('repair kit', () => {
    expect(goodInfo(s0, 'repairKit').stats).toBe('Repairs a structure by +25 hp');
  });
});

import { structureInfo } from '../../src/ui/goodInfo';
describe('structureInfo (built tiles)', () => {
  it('turret: name, range, damage, hp x/max', () => {
    expect(structureInfo(s0, 'turret', 25)).toBe('Turret Lv1/3 · range 3 · damage 6/step · hits walkers & raiders · hp 25/40');
    expect(structureInfo(s0, 'turret', 55, 2)).toBe('Turret Lv2/3 · range 3 · damage 9/step · hits walkers & raiders · hp 55/55');
    expect(structureInfo(withTech('turretMk2'), 'turret', 40)).toBe('Turret Lv1/3 · range 3 · damage 9/step · hits walkers & raiders · hp 40/40');
  });
  it('drone pad and fence', () => {
    expect(structureInfo(s0, 'drone', 20)).toBe('Drone pad Lv1/3 · anti-air · hits flyers only · range 4 · damage 4/step · hp 20/20');
    expect(structureInfo(withTech('reinforcedFence'), 'fence', 30)).toBe('Fence · blocks walkers · hp 30/60');
  });
  it('farmhouse has no info line; silo shows its storage', () => {
    expect(structureInfo(s0, 'farmhouse', 100)).toBe('');
    expect(structureInfo(s0, 'silo', 30)).toBe('Silo · +100 storage · hp 30/60');
    expect(structureInfo(withTech('biggerSilo'), 'silo', 60)).toBe('Silo · +200 storage · hp 60/60');
  });
});
