import type { BattleState, GameState } from '../core/state';

export interface FarmView {
  mount(el: HTMLElement): void;
  render(state: GameState, battle?: BattleState): void;
  /** Highlights one tile (or none); applied on the next render. */
  setSelected(pos: { x: number; y: number } | null): void;
  onTileTap(cb: (x: number, y: number) => void): void;
  destroy(): void;
}
