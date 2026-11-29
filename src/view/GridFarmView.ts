import { h } from '../ui/dom';
import { ALIEN_EMOJI, CROP_EMOJI, STRUCTURE_EMOJI } from '../ui/labels';
import type { BattleState, GameState, Tile } from '../core/state';
import type { FarmView } from './FarmView';

function tileGlyph(t: Tile): string {
  if (t.kind === 'wild') return '🌑';
  if (t.kind === 'cleared') return '▫️';
  if (t.kind === 'plot' && t.crop) return t.crop.ready ? CROP_EMOJI[t.crop.id] : '🌱';
  if (t.structure) return STRUCTURE_EMOJI[t.structure.type];
  return '▫️';
}

/** CSS-grid farm: one cell per tile, delegated tap handling. */
export class GridFarmView implements FarmView {
  private grid: HTMLElement | null = null;
  private cells: HTMLElement[] = [];
  private selected: { x: number; y: number } | null = null;
  private tap: ((x: number, y: number) => void) | null = null;

  mount(el: HTMLElement): void {
    this.grid = h('div', { class: 'farm-grid', role: 'grid', 'aria-label': 'Farm' });
    this.grid.addEventListener('click', (ev) => {
      const cell = (ev.target as HTMLElement).closest<HTMLElement>('[data-x]');
      if (cell && this.tap) this.tap(Number(cell.dataset.x), Number(cell.dataset.y));
    });
    el.append(this.grid);
  }

  render(state: GameState, battle?: BattleState): void {
    const grid = this.grid;
    if (!grid) return;
    const { w, h: height, tiles } = state.map;
    if (this.cells.length !== tiles.length) {
      grid.style.setProperty('--cols', String(w));
      this.cells = tiles.map((_, i) => h('div', { class: 'tile', 'data-x': i % w, 'data-y': Math.floor(i / w), role: 'gridcell' }));
      grid.replaceChildren(...this.cells);
      grid.style.setProperty('--rows', String(height));
    }
    const aliens = new Map<number, string>();
    for (const a of battle?.aliens ?? []) aliens.set(a.y * w + a.x, ALIEN_EMOJI[a.type]);
    const sel = this.selected;
    tiles.forEach((t, i) => {
      const cell = this.cells[i];
      if (!cell) return;
      const glyph = aliens.get(i) ?? tileGlyph(t);
      if (cell.textContent !== glyph) cell.textContent = glyph;
      cell.className = `tile tile-${t.kind}${t.crop?.ready ? ' ready' : ''}${sel && sel.x === i % w && sel.y === Math.floor(i / w) ? ' selected' : ''}`;
    });
  }

  setSelected(pos: { x: number; y: number } | null): void {
    this.selected = pos;
  }

  onTileTap(cb: (x: number, y: number) => void): void {
    this.tap = cb;
  }

  destroy(): void {
    this.grid?.remove();
    this.grid = null;
    this.cells = [];
    this.tap = null;
  }
}
