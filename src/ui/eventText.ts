import type { GameEvent } from '../core/state';
import { describeWave } from './labels';
import { config } from '../core/config';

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
      return `Delivery arrived: ${e.qty} × ${e.good} from ${config.suppliers.find((s) => s.id === e.supplier)?.name ?? e.supplier}.`;
    case 'waveArrived':
      return 'The aliens have arrived!';
    case 'cropRotted':
      return `A crop rotted at (${e.x}, ${e.y}).`;
    case 'gameOver':
      return e.reason === 'bankrupt' ? 'Bankrupt.' : 'The farmhouse fell.';
  }
}
