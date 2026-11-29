import { config, type StructureConfig } from './config';
import { addLog, ERR_LANDING_ZONE, inLandingZone, tileAt, withTile } from './farm';
import { ERR_STORAGE_TOO_FULL, perSiloCapacity, siloCapacity, siloUsed } from './storage';
import { techModifiers } from './tech';
import type { Action, GameState, Result, StructureType } from './state';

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
  const refund = config.market.basePrices[part] * config.demolishRefund;
  return { ok: true, state: withTile({ ...state, cash: state.cash + refund }, a.x, a.y, { kind: 'cleared' }) };
}

/** Max hp of a structure, including the reinforced-fence multiplier. */
export function maxHp(state: GameState, type: StructureType): number {
  return config.structures[type].hp * (type === 'fence' ? techModifiers(state).fenceHpMult : 1);
}

export function repair(state: GameState, a: Extract<Action, { type: 'repair' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  if (state.battle) return fail('Battle in progress');
  const s = t.structure;
  if (!s || s.hp >= maxHp(state, s.type)) return fail('Not damaged');
  const kits = state.silo.repairKit ?? 0;
  if (kits < 1) return fail('No repair kit');
  const hp = Math.min(maxHp(state, s.type), s.hp + config.repair.hpPerKit);
  const next = withTile(
    { ...state, silo: { ...state.silo, repairKit: kits - 1 } },
    a.x,
    a.y,
    { ...t, structure: { ...s, hp } },
  );
  return { ok: true, state: addLog(next, `Repaired ${s.type} (${hp}/${maxHp(state, s.type)}).`) };
}
