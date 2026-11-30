import { inLandingZone } from '../core/farm';
import { levelOf, towerStats } from '../core/structures';
import { h } from '../ui/dom';
import { CROP_EMOJI, STRUCTURE_EMOJI } from '../ui/labels';
import type { BattleState, GameMap, GameState, Tile } from '../core/state';
import { BattleOverlay } from './battleOverlay';
import type { FarmView } from './FarmView';

function tileGlyph(t: Tile): string {
  if (t.kind === 'wild') return ''; // drawn in CSS (regolith texture)
  if (t.structure?.type === 'fence') return ''; // drawn in CSS as a joined wall
  if (t.kind === 'cleared') return '▫️';
  if (t.kind === 'plot' && t.crop) return t.crop.ready ? CROP_EMOJI[t.crop.id] : '🌱';
  if (t.structure) return STRUCTURE_EMOJI[t.structure.type];
  return '▫️';
}

const isFence = (map: GameMap, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.w && y < map.h && map.tiles[y * map.w + x]?.structure?.type === 'fence';

/** Wall classes: which sides join a neighbouring fence (n/e/s/w), so runs of fence draw as one wall. */
export function wallClasses(map: GameMap, x: number, y: number): string {
  if (!isFence(map, x, y)) return '';
  const sides: [string, number, number][] = [['n', 0, -1], ['e', 1, 0], ['s', 0, 1], ['w', -1, 0]];
  return ` wall${sides.filter(([, dx, dy]) => isFence(map, x + dx, y + dy)).map(([s]) => ` j-${s}`).join('')}`;
}

/** CSS-grid farm: one cell per tile, delegated tap handling, plus a battle overlay for aliens. */
export class GridFarmView implements FarmView {
  private wrap: HTMLElement | null = null;
  private grid: HTMLElement | null = null;
  private readonly overlay = new BattleOverlay();
  private cells: HTMLElement[] = [];
  private selected: { x: number; y: number } | null = null;
  private tap: ((x: number, y: number) => void) | null = null;
  private paintCb: ((x: number, y: number, phase: 'start' | 'over') => void) | null = null;
  private selectMode = false;
  private w = 16;
  private picked: ReadonlySet<number> = new Set();
  private painting = false;
  private lastPainted = -1;
  private readonly endPaint = (): void => {
    this.painting = false;
    this.lastPainted = -1;
  };

  mount(el: HTMLElement): void {
    this.grid = h('div', { class: 'farm-grid', role: 'grid', 'aria-label': 'Farm' });
    this.grid.addEventListener('click', (ev) => {
      if (this.selectMode) return; // select mode paints on pointer events
      const cell = (ev.target as HTMLElement).closest<HTMLElement>('[data-x]');
      if (cell && this.tap) this.tap(Number(cell.dataset.x), Number(cell.dataset.y));
    });
    this.grid.addEventListener('pointerdown', (ev) => {
      if (!this.selectMode || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      const cell = this.cellAt(ev.clientX, ev.clientY);
      if (!cell) return;
      this.painting = true;
      this.lastPainted = this.indexOf(cell);
      this.paintCb?.(Number(cell.dataset.x), Number(cell.dataset.y), 'start');
    });
    this.grid.addEventListener('pointermove', (ev) => {
      if (!this.painting) return;
      // Touch pointers stay captured by the start tile, so locate the tile under the finger.
      const cell = this.cellAt(ev.clientX, ev.clientY);
      if (!cell || this.indexOf(cell) === this.lastPainted) return;
      this.lastPainted = this.indexOf(cell);
      this.paintCb?.(Number(cell.dataset.x), Number(cell.dataset.y), 'over');
    });
    window.addEventListener('pointerup', this.endPaint);
    window.addEventListener('pointercancel', this.endPaint);
    this.wrap = h('div', { class: 'farm-wrap' }, this.grid, this.overlay.el);
    el.append(this.wrap);
  }

  render(state: GameState, battle?: BattleState): void {
    const grid = this.grid;
    if (!grid) return;
    const { w, h: height, tiles } = state.map;
    this.w = w;
    if (this.cells.length !== tiles.length) {
      grid.style.setProperty('--cols', String(w));
      this.cells = tiles.map((_, i) => h('div', { class: 'tile', 'data-x': i % w, 'data-y': Math.floor(i / w), role: 'gridcell' }));
      grid.replaceChildren(...this.cells);
      grid.style.setProperty('--rows', String(height));
    }
    const sel = this.selected;
    // Range preview: the selected tower's reach (circle, dx²+dy² <= range²), not during a battle.
    const selS = sel && !battle ? tiles[sel.y * w + sel.x]?.structure : undefined;
    const reach = selS ? towerStats(state, selS.type, levelOf(selS))?.range ?? 0 : 0;
    tiles.forEach((t, i) => {
      const cell = this.cells[i];
      if (!cell) return;
      const x = i % w;
      const y = Math.floor(i / w);
      const landing = inLandingZone(state.map, x, y);
      const glyph = tileGlyph(t);
      const pad = t.structure?.type === 'drone'; // drone pads hover (glyph in its own span so only it moves)
      const span = cell.firstElementChild;
      if (pad) {
        if (!span || span.textContent !== glyph) cell.replaceChildren(h('span', { class: 'pad-glyph' }, glyph));
      } else if (span || cell.textContent !== glyph) {
        cell.textContent = glyph;
      }
      const s = t.structure;
      const lvl = s ? levelOf(s) : 1;
      const wild = t.kind === 'wild' && !landing ? ` wild-v${(x * 7 + y * 13) % 4}` : '';
      const inRange = sel && reach > 0 && (x - sel.x) ** 2 + (y - sel.y) ** 2 <= reach * reach ? ' in-range' : '';
      cell.className = `tile tile-${t.kind}${wild}${landing ? ' tile-landing' : ''}${wallClasses(state.map, x, y)}${lvl > 1 ? ` lv${lvl}` : ''}${inRange}${t.crop?.ready ? ' ready' : ''}${sel && sel.x === x && sel.y === y ? ' selected' : ''}${this.picked.has(i) ? ' picked' : ''}`;
    });
    this.overlay.render(w, height, battle);
  }

  setStepMs(ms: number): void {
    this.overlay.setStepMs(ms);
  }

  setSelected(pos: { x: number; y: number } | null): void {
    this.selected = pos;
  }

  setSelectMode(on: boolean): void {
    this.selectMode = on;
    this.grid?.classList.toggle('select-mode', on);
    if (!on) this.endPaint();
  }

  setPicked(picked: ReadonlySet<number>): void {
    this.picked = picked;
  }

  onTilePaint(cb: (x: number, y: number, phase: 'start' | 'over') => void): void {
    this.paintCb = cb;
  }

  private cellAt(clientX: number, clientY: number): HTMLElement | null {
    return document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('.tile[data-x]') ?? null;
  }

  private indexOf(cell: HTMLElement): number {
    return Number(cell.dataset.y) * this.w + Number(cell.dataset.x);
  }

  onTileTap(cb: (x: number, y: number) => void): void {
    this.tap = cb;
  }

  destroy(): void {
    window.removeEventListener('pointerup', this.endPaint);
    window.removeEventListener('pointercancel', this.endPaint);
    this.overlay.clear(true);
    this.wrap?.remove();
    this.wrap = null;
    this.grid = null;
    this.cells = [];
    this.tap = null;
    this.paintCb = null;
  }
}
