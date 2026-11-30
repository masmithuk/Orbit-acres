import {
  buildActions, clearActions, demolishActions, harvestActions, harvestAllActions, plantActions,
  plantAllActions, repairActions, repairAllActions, runBatch, sellAllProduceActions, type TilePos,
} from '../core/batch';
import { config } from '../core/config';
import { tileAt } from '../core/farm';
import { levelOf, maxHp } from '../core/structures';
import { techModifiers } from '../core/tech';
import { h } from './dom';
import { selectionTiles, type Selection } from './selection';
import type { Action, CropId, GameState, StructureType } from '../core/state';

/** A bulk button: either runs `actions` (after a preview) or, with `items`, opens a sub-menu. */
export interface BulkOption {
  id: string;
  label: string;
  /** Heading of the preview dialog. */
  title: string;
  actions?: Action[];
  items?: BulkOption[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cropIds = Object.keys(config.crops) as CropId[];
const emoji = (c: CropId) => config.display.cropEmoji[c];
/** True when applying `actions` would change something right now. */
const wouldDo = (state: GameState, actions: Action[]) => runBatch(state, actions).done.length > 0;

/** Crop sub-menu entries for a plant action builder; `suffix` gets the tiles the batch would plant. */
function plantItems(
  state: GameState,
  idPrefix: string,
  actionsFor: (crop: CropId) => Action[],
  suffix: (crop: CropId, planted: number) => string,
): BulkOption[] {
  const items: BulkOption[] = [];
  for (const crop of cropIds) {
    const actions = actionsFor(crop);
    const planted = runBatch(state, actions).done.length;
    if (planted === 0) continue;
    items.push({ id: `${idPrefix}-${crop}`, label: `${emoji(crop)} ${cap(crop)} (${suffix(crop, planted)})`, title: `Plant ${emoji(crop)} ${cap(crop)}`, actions });
  }
  return items;
}

/** Whole-farm bulk buttons that would do something now. Pure. */
export function barOptions(state: GameState): BulkOption[] {
  const out: BulkOption[] = [];
  const harvest = harvestAllActions(state);
  if (harvest.length) out.push({ id: 'harvest-all', label: `Harvest all (${harvest.length})`, title: 'Harvest all', actions: harvest });
  const items = plantItems(state, 'plant-all', (c) => plantAllActions(state, c), (_c, n) => `max ${n}`);
  if (items.length) out.push({ id: 'plant-all', label: 'Plant all ▾', title: 'Plant all', items });
  const repair = repairAllActions(state);
  if (repair.length) out.push({ id: 'repair-all', label: `Repair all (${repair.length})`, title: 'Repair all', actions: repair });
  const sell = sellAllProduceActions(state);
  if (sell.length) out.push({ id: 'sell-all', label: 'Sell all produce', title: 'Sell all produce', actions: sell });
  return out;
}

const BUILDABLE = (Object.keys(config.structures) as StructureType[]).filter((s) => config.structures[s].part);

/** Bulk buttons for the selected tiles, with counts. Pure. */
export function selectionOptions(state: GameState, tiles: TilePos[]): BulkOption[] {
  if (!tiles.length) return [];
  const out: BulkOption[] = [];
  const unit = config.clearCost * techModifiers(state).clearCostMult;
  const clear = clearActions(state, tiles).slice(0, unit > 0 ? Math.floor(state.cash / unit) : undefined);
  if (clear.length) {
    const cost = clear.length * unit;
    out.push({ id: 'sel-clear', label: `Clear ${clear.length} (${cost} cash)`, title: `Clear ${clear.length}`, actions: clear });
  }
  const items = plantItems(state, 'sel-plant', (c) => plantActions(state, tiles, c), (c) => `${state.silo[`seed:${c}`] ?? 0} seeds`);
  // Plantable tiles: min(cleared tiles, seeds held) for the best crop (each item already counts tiles it would plant).
  const cleared = Math.max(0, ...items.map((i) => runBatch(state, i.actions!).done.length));
  if (items.length) out.push({ id: 'sel-plant', label: `Plant ▾ ${cleared}`, title: `Plant ${cleared}`, items });
  for (const structure of BUILDABLE) {
    const actions = buildActions(state, tiles, structure);
    if (!actions.length || !wouldDo(state, actions)) continue;
    const held = state.silo[config.structures[structure].part!] ?? 0;
    const label = `${config.display.structureEmoji[structure]} ${structure}`;
    out.push({ id: `sel-build-${structure}`, label: `Build ${label} ${actions.length} (${held} held)`, title: `Build ${label}`, actions });
  }
  const harvest = harvestActions(state, tiles);
  if (harvest.length) out.push({ id: 'sel-harvest', label: `Harvest ${harvest.length}`, title: `Harvest ${harvest.length}`, actions: harvest });
  const repair = repairActions(state, tiles);
  if (repair.length) out.push({ id: 'sel-repair', label: `Repair ${repair.length}`, title: `Repair ${repair.length}`, actions: repair });
  const demolish = demolishActions(state, tiles);
  if (demolish.length) out.push({ id: 'sel-demolish', label: `Demolish ${demolish.length}`, title: `Demolish ${demolish.length}`, actions: demolish });
  return out;
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Live status of the selected tiles from the current state (growing/ready/empty/wild/structures). Pure. */
export function selectionStatus(state: GameState, tiles: TilePos[]): string[] {
  const mods = techModifiers(state);
  let wild = 0;
  let empty = 0;
  let growing = 0;
  let nextReady = Infinity;
  let ready = 0;
  let rotIn = Infinity;
  const structures = new Map<StructureType, { n: number; hp: number; max: number }>();
  for (const p of tiles) {
    const t = tileAt(state.map, p.x, p.y);
    if (!t) continue;
    if (t.kind === 'wild') wild++;
    else if (t.kind === 'cleared') empty++;
    else if (t.crop) {
      if (t.crop.ready) {
        ready++;
        rotIn = Math.min(rotIn, Math.max(1, config.rotAfterDays - t.crop.daysReady));
      } else {
        growing++;
        const total = Math.max(config.techEffects.minGrowDays, config.crops[t.crop.id].growDays + mods.growDaysDelta);
        nextReady = Math.min(nextReady, Math.max(1, total - t.crop.growth));
      }
    }
    if (t.structure) {
      const max = maxHp(state, t.structure.type, levelOf(t.structure));
      const cur = structures.get(t.structure.type);
      if (!cur) structures.set(t.structure.type, { n: 1, hp: t.structure.hp, max });
      else structures.set(t.structure.type, { n: cur.n + 1, hp: Math.min(cur.hp, t.structure.hp), max });
    }
  }
  const out: string[] = [];
  if (growing) out.push(`${growing} growing: ready in ${days(nextReady)}`);
  if (ready) out.push(`${ready} ready (rots in ${days(rotIn)})`);
  if (empty) {
    const seeds = (Object.keys(config.crops) as CropId[]).some((c) => (state.silo[`seed:${c}`] ?? 0) > 0);
    out.push(`${empty} empty${seeds ? '' : ' (no seeds held)'}`);
  }
  if (wild) out.push(`${wild} wild`);
  for (const [type, v] of structures) {
    out.push(v.n === 1 ? `${type} ${v.hp}/${v.max} hp` : `${v.n} ${type} (lowest ${v.hp}/${v.max} hp)`);
  }
  return out;
}

// ---- rendering -----------------------------------------------------------------------------

export interface OptionHandlers {
  openMenu: string | null;
  disabled: boolean;
  onMenu: (id: string | null) => void;
  onRun: (opt: BulkOption) => void;
}

function renderOptions(options: BulkOption[], o: OptionHandlers): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const opt of options) {
    const open = o.openMenu === opt.id;
    out.push(h('button', {
      class: `bulk-btn${open ? ' on' : ''}`,
      'data-testid': `bulk-${opt.id}`,
      'aria-expanded': opt.items ? String(open) : null,
      disabled: o.disabled,
      onClick: () => (opt.items ? o.onMenu(open ? null : opt.id) : o.onRun(opt)),
    }, opt.label));
    if (opt.items && open) {
      out.push(h('div', { class: 'bulk-menu' },
        ...opt.items.map((item) =>
          h('button', { class: 'bulk-btn', 'data-testid': `bulk-${item.id}`, disabled: o.disabled, onClick: () => o.onRun(item) }, item.label))));
    }
  }
  return out;
}

export interface BarProps extends OptionHandlers {
  state: GameState;
  selectMode: boolean;
  onToggleSelect: () => void;
}

/** The "Bulk" bar under the map: Select toggle plus whole-farm bulk buttons. */
export function renderBulkBar(el: HTMLElement, p: BarProps): void {
  el.replaceChildren(
    h('button', {
      class: `bulk-btn${p.selectMode ? ' on' : ''}`,
      'data-testid': 'select-toggle',
      'aria-pressed': String(p.selectMode),
      disabled: p.disabled,
      onClick: p.onToggleSelect,
    }, p.selectMode ? '☑ Select' : '☐ Select'),
    ...renderOptions(p.disabled ? [] : barOptions(p.state), p),
  );
}

export interface SelectionPanelProps extends OptionHandlers {
  state: GameState;
  selection: Selection;
  onSelectAllCleared: () => void;
  onClearSelection: () => void;
}

/** Tile-panel content while select mode is on. */
export function renderSelectionPanel(el: HTMLElement, p: SelectionPanelProps): void {
  const n = p.selection.size;
  const tiles = selectionTiles(p.selection, p.state.map.w);
  const options = p.disabled ? [] : selectionOptions(p.state, tiles);
  el.replaceChildren(
    h('h3', { 'data-testid': 'selection-count' }, n ? `${n} tile${n === 1 ? '' : 's'} selected` : 'Select mode: tap or drag tiles'),
    h('div', { class: 'bulk-row' },
      h('button', { class: 'bulk-btn', 'data-testid': 'select-all-cleared', disabled: p.disabled, onClick: p.onSelectAllCleared }, 'Select all cleared'),
      h('button', { class: 'bulk-btn', 'data-testid': 'select-clear', disabled: p.disabled || n === 0, onClick: p.onClearSelection }, 'Clear selection')),
    ...(n ? [h('p', { class: 'selection-status', 'data-testid': 'selection-status' }, selectionStatus(p.state, tiles).join(' · '))] : []),
    h('div', { class: 'bulk-row' }, ...renderOptions(options, p)),
  );
}

/** Preview dialog body: title, summary lines, Confirm (only when something would happen) and Cancel. */
export function renderBulkPreview(title: string, lines: string[], canConfirm: boolean, onConfirm: () => void, onCancel: () => void): HTMLElement {
  return h('div', { class: 'modal bulk-modal', role: 'dialog', 'data-testid': 'bulk-preview' },
    h('h3', null, title),
    h('div', { class: 'bulk-lines', 'data-testid': 'bulk-lines' }, ...lines.map((l) => h('div', null, l))),
    h('button', { class: 'sheet-btn', 'data-testid': 'bulk-confirm', disabled: !canConfirm, onClick: onConfirm }, 'Confirm'),
    h('button', { class: 'sheet-btn secondary', 'data-testid': 'bulk-cancel', onClick: onCancel }, 'Cancel'),
  );
}
