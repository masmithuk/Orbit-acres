import { config } from '../core/config';
import { levelOf, towerStats } from '../core/structures';
import { waveAliens } from '../core/waves';
import type { AlienType, GameState, StructureType } from '../core/state';

const TARGETS: Record<AlienType, string> = {
  grunt: 'Walks; eats crops, then silo, then farmhouse. Chews through fences.',
  flyer: 'Flies over fences; eats 2 crops then leaves. Drones hit it fully, turrets at half damage.',
  raider: 'Tough walker; goes straight for silos, then the farmhouse.',
};

export interface AlienIntel {
  type: AlienType;
  count: number;
  hp: number;
  speed: number;
  dmg: number;
  flies: boolean;
  note: string;
}

export interface TowerIntel {
  x: number;
  y: number;
  type: StructureType;
  level: number;
  maxLevel: number;
  dmg: number;
  range: number;
  hp: number;
  maxHp: number;
  antiAir: boolean;
  airDmg: number;
  nextCost: number | null;
  /** Stats at the next level (null when maxed). */
  next: { dmg: number; range: number; maxHp: number } | null;
}

export interface WaveIntel {
  index: number;
  daysLeft: number;
  /** True before the warning: counts are a forecast that grows with crop attraction. */
  forecast: boolean;
  inBattle: boolean;
  aliens: AlienIntel[];
  /** Live counts per type during a battle. */
  remaining: Partial<Record<AlienType, number>>;
  groundHp: number;
  airHp: number;
  towers: TowerIntel[];
  /** Total tower damage per battle step against walkers / flyers (turrets count at half vs flyers). */
  groundDps: number;
  airDps: number;
  warnings: string[];
}

/** Everything the Wave tab shows, derived from state and config. Pure. */
export function waveIntel(state: GameState): WaveIntel {
  const w = state.nextWave;
  const daysLeft = w.day - state.day;
  const inBattle = state.battle !== null;
  const forecast = !inBattle && daysLeft > config.waves.warnDays;
  const mix = forecast ? waveAliens(state, w.index) : w.aliens;
  const aliens: AlienIntel[] = mix.map(({ type, count }) => {
    const c = config.aliens[type];
    return { type, count, hp: c.hp, speed: c.speed, dmg: c.dmg, flies: c.flies, note: TARGETS[type] };
  });
  const remaining: Partial<Record<AlienType, number>> = {};
  for (const a of state.battle?.aliens ?? []) remaining[a.type] = (remaining[a.type] ?? 0) + 1;
  const towers: TowerIntel[] = [];
  state.map.tiles.forEach((t, i) => {
    const s = t.structure;
    if (!s) return;
    const level = levelOf(s);
    const st = towerStats(state, s.type, level);
    if (!st) return;
    const nx = st.nextCost === null ? null : towerStats(state, s.type, level + 1);
    towers.push({
      x: i % state.map.w,
      y: Math.floor(i / state.map.w),
      type: s.type,
      level,
      maxLevel: st.maxLevel,
      dmg: st.dmg,
      range: st.range,
      hp: s.hp,
      maxHp: st.maxHp,
      antiAir: st.antiAir,
      airDmg: st.airDmg,
      nextCost: st.nextCost,
      next: nx ? { dmg: nx.dmg, range: nx.range, maxHp: nx.maxHp } : null,
    });
  });
  const sumHp = (fly: boolean) => aliens.filter((a) => a.flies === fly).reduce((n, a) => n + a.hp * a.count, 0);
  const sumDps = (air: boolean) =>
    towers.reduce((n, t) => n + (air ? (t.antiAir ? t.dmg : t.airDmg) : t.antiAir ? 0 : t.dmg), 0);
  const groundHp = sumHp(false);
  const airHp = sumHp(true);
  const groundDps = sumDps(false);
  const airDps = sumDps(true);
  const warnings: string[] = [];
  if (airHp > 0 && !towers.some((t) => t.antiAir)) warnings.push('Flyers incoming and no drones: turrets only do half damage to them. Research Drones.');
  if (groundHp > 0 && groundDps === 0) warnings.push('No turrets: walkers will reach your crops.');
  return { index: w.index, daysLeft, forecast, inBattle, aliens, remaining, groundHp, airHp, towers, groundDps, airDps, warnings };
}
