import type { BattleState, GameState } from '../core/state';

export interface FarmView {
  mount(el: HTMLElement): void;
  render(state: GameState, battle?: BattleState): void;
  /** Highlights one tile (or none); applied on the next render. */
  setSelected(pos: { x: number; y: number } | null): void;
  onTileTap(cb: (x: number, y: number) => void): void;
  /** Select mode: taps and pointer drags paint tiles instead of firing `onTileTap`. */
  setSelectMode(on: boolean): void;
  /** Highlights the multi-selected tiles (map indices); applied on the next render. */
  setPicked(picked: ReadonlySet<number>): void;
  /** Select-mode gesture: `start` on pointer down over a tile, `over` for each further tile dragged across. */
  onTilePaint(cb: (x: number, y: number, phase: 'start' | 'over') => void): void;
  /** Battle step length in ms (current speed), used for the alien glide between tiles. */
  setStepMs(ms: number): void;
  destroy(): void;
}
