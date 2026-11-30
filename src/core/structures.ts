import { config, type StructureConfig } from './config';
import { addLog, ERR_LANDING_ZONE, inLandingZone, tileAt, withTile } from './farm';
import { ERR_STORAGE_TOO_FULL, perSiloCapacity, siloCapacity, siloUsed } from './storage';
import { techModifiers } from './tech';
import type { Action, GameState, Result, Structure, StructureType } from './state';

const fail = (error: string): Result => ({ ok: false, error });

export function build(state: GameState, a: Extract<Action, { type: 'build' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (inLandingZone(state.map, a.x, a.y)) return fail(ERR_LANDING_ZONE);
  const cfg = config.structures[a.structure] as StructureConfig | undefined;
  const part = cfg?.part;
  if (!cfg || !part) return fail('Cannot build that');
  if (t.kind !== 'cleared') return fail('Tile must be cleared');
  const mods = techModifiers(state);
  if (a.structure === 'drone' && !mods.drones) return fail('Requires research');
  const hp = a.structure === 'fence' ? cfg.hp * mods.fenceHpMult : cfg.hp;
  const have = state.silo[part] ?? 0;
  if (have < 1) return fail('No parts');
  const next = withTile(
    { ...state, silo: { ...state.silo, [part]: have - 1 } },
    a.x,
    a.y,
    { kind: 'structure', structure: { type: a.structure, hp } },
  );
  return { ok: true, state: next };
}

export function demolish(state: GameState, a: Extract<Action, { type: 'demolish' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (t.kind !== 'structure' || !t.structure) return fail('No structure');
  const part = config.structures[t.structure.type].part;
  if (!part) return fail('Cannot demolish that');
  if (t.structure.type === 'silo' && siloUsed(state) > siloCapacity(state) - perSiloCapacity(state)) {
    return fail(ERR_STORAGE_TOO_FULL);
  }
  const spent = (config.towerLevels[t.structure.type] ?? []).slice(0, levelOf(t.structure) - 1).reduce((n, l) => n + l.cost, 0);
  const refund = (config.market.basePrices[part] + spent) * config.demolishRefund;
  return { ok: true, state: withTile({ ...state, cash: state.cash + refund }, a.x, a.y, { kind: 'cleared' }) };
}

/** Upgrade level of a structure (1 when unset or malformed). */
export function levelOf(s: Pick<Structure, 'level'>): number {
  const l = s.level;
  return typeof l === 'number' && Number.isInteger(l) && l >= 1 ? l : 1;
}

/** Highest level a structure type can reach (1 = not upgradable). */
export function maxLevel(type: StructureType): number {
  return 1 + (config.towerLevels[type]?.length ?? 0);
}

/** Upgrade steps applied up to `level` (each adds dmg/range/hp). */
function bonuses(type: StructureType, level: number) {
  const steps = (config.towerLevels[type] ?? []).slice(0, Math.max(0, level - 1));
  return steps.reduce((a, b) => ({ dmg: a.dmg + b.dmg, range: a.range + b.range, hp: a.hp + b.hp }), { dmg: 0, range: 0, hp: 0 });
}

/** Max hp of a structure, including the reinforced-fence multiplier and tower level. */
export function maxHp(state: GameState, type: StructureType, level = 1): number {
  return config.structures[type].hp * (type === 'fence' ? techModifiers(state).fenceHpMult : 1) + bonuses(type, level).hp;
}

export interface TowerStats {
  level: number;
  maxLevel: number;
  dmg: number;
  range: number;
  maxHp: number;
  antiAir: boolean;
  /** Damage per step against flyers when not anti-air (0 = cannot hit them). */
  airDmg: number;
  /** Cash for the next level, or null at max level. */
  nextCost: number | null;
}

/** Combat stats of a turret/drone at a given level (null for structures that do not shoot). */
export function towerStats(state: GameState, type: StructureType, level = 1): TowerStats | null {
  const c = config.structures[type];
  if (c.range === undefined || c.dmg === undefined) return null;
  const b = bonuses(type, level);
  const mult = type === 'turret' ? techModifiers(state).turretDmgMult : 1;
  const next = config.towerLevels[type]?.[level - 1];
  return {
    level,
    maxLevel: maxLevel(type),
    dmg: (c.dmg + b.dmg) * mult,
    range: c.range + b.range,
    maxHp: maxHp(state, type, level),
    antiAir: c.antiAir === true,
    airDmg: c.antiAir ? 0 : (c.dmg + b.dmg) * mult * (c.airMult ?? 0),
    nextCost: next ? next.cost : null,
  };
}

export function upgrade(state: GameState, a: Extract<Action, { type: 'upgrade' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (state.battle) return fail('Battle in progress');
  const s = t.structure;
  if (!s) return fail('No structure');
  const level = levelOf(s);
  const stats = towerStats(state, s.type, level);
  if (!stats) return fail('Cannot upgrade that');
  if (stats.nextCost === null) return fail('Max level');
  if (state.cash < stats.nextCost) return fail('Not enough cash');
  const gain = maxHp(state, s.type, level + 1) - maxHp(state, s.type, level);
  const next = withTile({ ...state, cash: state.cash - stats.nextCost }, a.x, a.y, {
    ...t,
    structure: { ...s, level: level + 1, hp: s.hp + gain },
  });
  return { ok: true, state: addLog(next, `Upgraded ${s.type} to level ${level + 1}.`) };
}

export function repair(state: GameState, a: Extract<Action, { type: 'repair' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (state.battle) return fail('Battle in progress');
  const s = t.structure;
  const max = s ? maxHp(state, s.type, levelOf(s)) : 0;
  if (!s || s.hp >= max) return fail('Not damaged');
  const kits = state.silo.repairKit ?? 0;
  if (kits < 1) return fail('No repair kit');
  const hp = Math.min(max, s.hp + config.repair.hpPerKit);
  const next = withTile(
    { ...state, silo: { ...state.silo, repairKit: kits - 1 } },
    a.x,
    a.y,
    { ...t, structure: { ...s, hp } },
  );
  return { ok: true, state: addLog(next, `Repaired ${s.type} (${hp}/${max}).`) };
}
