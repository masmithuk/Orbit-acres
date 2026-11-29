import { config } from '../core/config';
import { perSiloCapacity } from '../core/storage';
import { maxHp } from '../core/structures';
import { TECH_GATED_GOODS, techModifiers } from '../core/tech';
import type { CropId, GameState, GoodId, StructureType } from '../core/state';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const isCrop = (g: string): g is CropId => Object.hasOwn(config.crops, g);

const attraction = (a: number) =>
  a >= config.display.attractionLevels.high ? 'High' : a >= config.display.attractionLevels.med ? 'Med' : 'Low';

/** Flavour line plus a stats line derived from config and tech modifiers (so the numbers stay true). */
export function goodInfo(state: GameState, good: GoodId): { flavour: string; stats: string } {
  const flavour = config.display.goodFlavour[good];
  const m = techModifiers(state);
  const gate = (g: GoodId) => {
    const t = TECH_GATED_GOODS[g];
    return t && !m[t.mod] ? ` · needs ${t.research} research` : '';
  };
  const { turret, drone } = config.structures;
  let stats = '';
  if (good.startsWith('seed:')) {
    const id = good.slice(5) as CropId;
    const c = config.crops[id];
    const days = Math.max(config.techEffects.minGrowDays, c.growDays + m.growDaysDelta);
    stats = `Grows ${cap(id)} in ${days} days · yields ${c.yield + m.yieldBonus} · sells ~${c.basePrice} each${gate(good)}`;
  } else if (isCrop(good)) {
    const c = config.crops[good];
    stats = `Sells ~${c.basePrice} · spoils ${Math.round(c.spoilPerDay * 100)}%/day · alien attraction ${attraction(c.attraction)}`;
  } else if (good === 'fencePart') {
    stats = `Builds a fence · HP ${config.structures.fence.hp * m.fenceHpMult} · blocks walkers`;
  } else if (good === 'turretKit') {
    stats = `Builds a turret · range ${turret.range} · damage ${turret.dmg! * m.turretDmgMult} · hits walkers & raiders`;
  } else if (good === 'droneKit') {
    stats = `Builds a drone pad · anti-air · hits flyers only · range ${drone.range} · damage ${drone.dmg}${gate(good)}`;
  } else if (good === 'siloKit') {
    stats = `Builds a silo · +${perSiloCapacity(state)} storage · HP ${config.structures.silo.hp}`;
  } else if (good === 'repairKit') {
    stats = `Repairs a structure by +${config.repair.hpPerKit} hp`;
  }
  return { flavour, stats };
}

/** Stats line for a built structure tile ("Turret · range 3 · damage 6 · hp 25/40"); empty for the farmhouse. */
export function structureInfo(state: GameState, type: StructureType, hp: number): string {
  const m = techModifiers(state);
  const { turret, drone } = config.structures;
  const tail = `hp ${hp}/${maxHp(state, type)}`;
  switch (type) {
    case 'fence': return `Fence · blocks walkers · ${tail}`;
    case 'turret': return `Turret · range ${turret.range} · damage ${turret.dmg! * m.turretDmgMult} · ${tail}`;
    case 'silo': return `Silo · +${perSiloCapacity(state)} storage · ${tail}`;
    case 'drone': return `Drone pad · anti-air · hits flyers only · range ${drone.range} · damage ${drone.dmg} · ${tail}`;
    default: return '';
  }
}
