import type { GameEvent } from '../core/state';
import { describeWave, goodLabel } from './labels';
import { config } from '../core/config';
import { findSupplier } from '../core/market';

/** Player-facing line for a core event. */
export function describeEvent(e: GameEvent): string {
  switch (e.kind) {
    case 'harvestReady':
      return `Crop ready at (${e.x}, ${e.y}).`;
    case 'marketShock':
      return e.text;
    case 'waveWarning':
      return describeWave(e.wave, config.waves.warnDays);
    case 'delivery':
      return `📦 Delivered: ${e.qty} × ${goodLabel(e.good)} (${findSupplier(e.supplier)?.name ?? e.supplier})`;
    case 'waveArrived':
      return 'The aliens have arrived!';
    case 'cropRotted':
      return `A crop rotted at (${e.x}, ${e.y}).`;
    case 'gameOver':
      return e.reason === 'bankrupt' ? 'Bankrupt.' : 'The farmhouse fell.';
  }
}
