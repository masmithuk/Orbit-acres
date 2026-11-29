import { config } from './config';

export type MiniGameTask = { kind: 'plough' | 'fertilise' | 'cultivate' | 'water'; x: number; y: number };

/** Interface only; no implementation ships in the MVP and nothing in gameplay uses it. */
export interface MiniGame {
  run(task: MiniGameTask): Promise<{ quality: number }>;
}

/** Linear bonus: 0 -> -0.1, 0.5 -> 0, 1 -> +0.2. Quality is clamped to [0,1]. */
export function miniGameBonus(quality: number): number {
  const { mid, min, max } = config.miniGame;
  const q = Math.min(1, Math.max(0, quality));
  return q >= mid ? ((q - mid) / (1 - mid)) * max : ((mid - q) / mid) * min;
}
