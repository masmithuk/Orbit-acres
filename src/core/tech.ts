import { config } from './config';
import type { Action, GameState, GoodId, Result, TechId } from './state';

export interface TechModifiers {
  yieldBonus: number;
  growDaysDelta: number;
  clearCostMult: number;
  fenceHpMult: number;
  turretDmgMult: number;
  spreadMult: number;
  siloBonus: number;
  autoRepair: boolean;
  forecast: boolean;
  drones: boolean;
  voidmelon: boolean;
}

/**
 * Goods whose use is gated by a tech modifier (the single mapping): which modifier unlocks them,
 * the research name to show, and the verb for what the good is used for.
 */
export const TECH_GATED_GOODS: Partial<Record<GoodId, { mod: 'drones' | 'voidmelon'; research: string; verb: string }>> = {
  'seed:voidmelon': { mod: 'voidmelon', research: 'Exotic crops', verb: 'plant' },
  droneKit: { mod: 'drones', research: 'Drones', verb: 'build' },
};

export const hasTech = (state: GameState, id: TechId): boolean => state.tech.includes(id);

/** Single source for every tech-driven number; call sites read from here. */
export function techModifiers(state: GameState): TechModifiers {
  const has = (id: TechId) => hasTech(state, id);
  const e = config.techEffects;
  return {
    yieldBonus: has('betterSeeds') ? e.yieldBonus : 0,
    growDaysDelta: has('irrigation') ? e.growDaysDelta : 0,
    clearCostMult: has('landSurvey') ? e.clearCostMult : 1,
    fenceHpMult: has('reinforcedFence') ? e.fenceHpMult : 1,
    turretDmgMult: has('turretMk2') ? e.turretDmgMult : 1,
    spreadMult: has('lowFees') ? e.spreadMult : 1,
    siloBonus: has('biggerSilo') ? config.siloStorage.biggerSiloBonus : 0,
    autoRepair: has('autoRepair'),
    forecast: has('forecast'),
    drones: has('drones'),
    voidmelon: has('exoticCrops'),
  };
}

const fail = (error: string): Result => ({ ok: false, error });

export function research(state: GameState, a: Extract<Action, { type: 'research' }>): Result {
  if (!Object.hasOwn(config.tech, a.tech)) return fail('Unknown tech');
  const node = config.tech[a.tech] as (typeof config.tech)[string];
  if (hasTech(state, a.tech)) return fail('Already researched');
  if (!node.requires.every((r) => hasTech(state, r))) return fail('Missing prerequisite');
  if (state.cash < node.cost) return fail('Not enough cash');
  const log = [...state.log, `Researched ${node.name}.`].slice(-20);
  return { ok: true, state: { ...state, cash: state.cash - node.cost, tech: [...state.tech, a.tech], log } };
}

export function buyTicket(state: GameState): Result {
  if (!hasTech(state, 'ticketLicence')) return fail('Requires ticket licence');
  if (state.cash < config.ticketPrice) return fail('Not enough cash');
  const log = [...state.log, 'You bought a ticket home. You win!'].slice(-20);
  return { ok: true, state: { ...state, cash: state.cash - config.ticketPrice, status: 'won', log } };
}

/** Heals every structure by a fraction of its max hp (fence max includes fenceHpMult). */
export function applyAutoRepair(state: GameState): GameState {
  const m = techModifiers(state);
  if (!m.autoRepair) return state;
  const tiles = state.map.tiles.map((t) => {
    const s = t.structure;
    if (!s) return t;
    const lvl = typeof s.level === 'number' && s.level > 1 ? s.level : 1;
    const bonus = (config.towerLevels[s.type] ?? []).slice(0, lvl - 1).reduce((n, b) => n + b.hp, 0);
    const max = config.structures[s.type].hp * (s.type === 'fence' ? m.fenceHpMult : 1) + bonus;
    const hp = Math.min(max, s.hp + max * config.techEffects.autoRepairFrac);
    return { ...t, structure: { ...s, hp } };
  });
  return { ...state, map: { ...state.map, tiles } };
}
