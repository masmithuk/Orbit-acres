import { config } from '../core/config';
import { levelOf, maxHp, towerStats } from '../core/structures';
import { techModifiers } from '../core/tech';
import { waveHint } from '../core/waves';
import type { Action, AlienType, CropId, GameState, GoodId, StructureType, WaveSpec } from '../core/state';

export const CROP_EMOJI: Record<CropId, string> = config.display.cropEmoji;
export const STRUCTURE_EMOJI: Record<StructureType, string> = config.display.structureEmoji;
export const ALIEN_EMOJI: Record<AlienType, string> = { grunt: '👾', flyer: '🦇', raider: '🦀' };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Part names come from config.display.partName ("🔫 turret kit"); capitalise the word after the emoji. */
const partLabel = (good: GoodId): string | undefined =>
  config.display.partName[good]?.replace(/^(\S+ )(.)/u, (_m, emoji: string, c: string) => emoji + c.toUpperCase());

export function goodLabel(good: GoodId): string {
  if (good.startsWith('seed:')) {
    const c = good.slice(5) as CropId;
    return `🌱 ${cap(c)} seed`;
  }
  const crop = good as CropId;
  if (crop in CROP_EMOJI) return `${CROP_EMOJI[crop]} ${cap(crop)}`;
  return partLabel(good) ?? good;
}

export function describeWave(w: WaveSpec, daysLeft: number): string {
  const mix = w.aliens.map((a) => `${a.count} ${a.type}${a.count > 1 ? 's' : ''}`).join(', ');
  const hint = waveHint(w.index);
  return `Wave ${w.index} in ${daysLeft} day${daysLeft === 1 ? '' : 's'}: ${mix}${hint ? `. ${hint}` : ''}`;
}

export function actionLabel(state: GameState, a: Action): string {
  switch (a.type) {
    case 'clear':
      return `Clear land (${config.clearCost * techModifiers(state).clearCostMult} cash)`;
    case 'plant':
      return `Plant ${CROP_EMOJI[a.crop]} ${cap(a.crop)} (${state.silo[`seed:${a.crop}`] ?? 0} seeds)`;
    case 'harvest':
      return 'Harvest';
    case 'build':
      return `Build ${STRUCTURE_EMOJI[a.structure]} ${a.structure}`;
    case 'repair':
      return `Repair (+${config.repair.hpPerKit} hp, 1 kit)`;
    case 'demolish':
      return 'Demolish (refund half)';
    case 'upgrade': {
      const s = state.map.tiles[a.y * state.map.w + a.x]?.structure;
      if (!s) return 'Upgrade';
      const lvl = levelOf(s);
      const now = towerStats(state, s.type, lvl);
      const nxt = towerStats(state, s.type, lvl + 1);
      if (!now || !nxt) return 'Upgrade';
      const rng = nxt.range > now.range ? ` · range ${now.range}→${nxt.range}` : '';
      return `⬆ Upgrade to Lv${lvl + 1} (${now.nextCost} cash): dmg ${now.dmg}→${nxt.dmg}${rng} · hp +${nxt.maxHp - now.maxHp}`;
    }
    default:
      return a.type;
  }
}

export function describeTile(state: GameState, x: number, y: number): string {
  const t = state.map.tiles[y * state.map.w + x];
  if (!t) return '';
  if (t.kind === 'wild') return 'Wild land';
  if (t.kind === 'cleared') return 'Cleared land';
  if (t.kind === 'plot' && t.crop) {
    const need = Math.max(config.techEffects.minGrowDays, config.crops[t.crop.id].growDays + techModifiers(state).growDaysDelta);
    const status = t.crop.ready ? 'ready to harvest' : `growing ${t.crop.growth}/${need}`;
    return `${CROP_EMOJI[t.crop.id]} ${cap(t.crop.id)}, ${status}`;
  }
  if (t.structure) {
    const lvl = levelOf(t.structure);
    const tag = towerStats(state, t.structure.type, lvl) ? ` Lv${lvl}` : '';
    return `${STRUCTURE_EMOJI[t.structure.type]} ${cap(t.structure.type)}${tag}, hp ${t.structure.hp}/${maxHp(state, t.structure.type, lvl)}`;
  }
  return '';
}
