import type { BattleState, GameState } from '../core/state';

export interface FarmView {
  mount(el: HTMLElement): void;
  render(state: GameState, battle?: BattleState): void;
  onTileTap(cb: (x: number, y: number) => void): void;
  destroy(): void;
}
