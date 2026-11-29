import { config, type StructureConfig } from './config';
import { tileAt, withTile } from './farm';
import { techModifiers } from './tech';
import type { Action, GameState, Result } from './state';

const fail = (error: string): Result => ({ ok: false, error });

export function build(state: GameState, a: Extract<Action, { type: 'build' }>): Result {
  const t = tileAt(state.map, a.x, a.y);
  if (!t) return fail('Out of bounds');
  const cfg = config.structures[a.structure] as StructureConfig | undefined;
  if (!cfg || !cfg.part) return fail('Cannot build that');
  if (t.kind !== 'cleared') return fail('Tile must be cleared');
  const mods = techModifiers(state);
  if (a.structure === 'drone' && !mods.drones) return fail('Requires research');
  const hp = a.structure === 'fence' ? cfg.hp * mods.fenceHpMult : cfg.hp;
  const have = state.silo[cfg.part] ?? 0;
  if (have < 1) return fail('No parts');
  const next = withTile(
    { ...state, silo: { ...state.silo, [cfg.part]: have - 1 } },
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
  const refund = config.market.basePrices[part] * config.demolishRefund;
  return { ok: true, state: withTile({ ...state, cash: state.cash + refund }, a.x, a.y, { kind: 'cleared' }) };
}
