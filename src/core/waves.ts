import { config } from './config';
import type { AlienType, GameEvent, GameState, WaveSpec } from './state';

/** Sum of attraction of all planted crops. */
export function farmAttraction(state: GameState): number {
  let sum = 0;
  for (const t of state.map.tiles) {
    if (t.kind === 'plot' && t.crop) sum += config.crops[t.crop.id].attraction;
  }
  return sum;
}

/** Alien composition for wave `index` (1-based) given the current farm. */
export function waveAliens(state: GameState, index: number): WaveSpec['aliens'] {
  const c = config.waves;
  const total = c.baseCount + (index - 1) * c.perWave + Math.floor(farmAttraction(state) / c.attractionPerExtra);
  const flyers = index >= c.flyerFromWave ? Math.floor(total / c.flyerDivisor) : 0;
  const raiders = index >= c.raiderFromWave ? Math.floor(total / c.raiderDivisor) : 0;
  const grunts = total - flyers - raiders;
  const mix: [AlienType, number][] = [
    ['grunt', grunts],
    ['flyer', flyers],
    ['raider', raiders],
  ];
  return mix.filter(([, count]) => count > 0).map(([type, count]) => ({ type, count }));
}

/** Extra guidance appended to a wave's warning text ('' when none). */
export function waveHint(index: number): string {
  if (index === 1) return config.guidance.wave1;
  if (index === config.waves.flyerFromWave) return config.guidance.flyerWave;
  if (index === config.waves.flyerFromWave - 1) return config.guidance.flyerSoon;
  return '';
}

/** Plans the wave after `state.nextWave` (treated as the wave just finished). */
export function planNextWave(state: GameState): WaveSpec {
  const c = config.waves;
  const k = state.nextWave.index;
  const interval = Math.max(c.minInterval, c.startInterval - Math.floor((k - 1) / c.shrinkEvery));
  const index = k + 1;
  return { index, day: state.nextWave.day + interval, aliens: waveAliens(state, index) };
}

/** Emits warning/arrival events for the current day. Does not advance the day. */
export function checkWave(state: GameState): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  if (state.day === state.nextWave.day - config.waves.warnDays) {
    const nextWave = { ...state.nextWave, aliens: waveAliens(state, state.nextWave.index) };
    state = { ...state, nextWave };
    events.push({ kind: 'waveWarning', wave: nextWave });
  } else if (state.day >= state.nextWave.day) {
    events.push({ kind: 'waveArrived' });
  }
  return { state, events };
}
