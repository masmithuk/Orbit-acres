import { config } from './config';
import { tileAt } from './farm';
import { ERR_SILO_FULL } from './storage';
import { techModifiers } from './tech';
import type { Action, CropId, GameState, GoodId } from './state';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cropEmoji = (c: CropId) => config.display.cropEmoji[c];
const crops = Object.keys(config.crops) as CropId[];
const seedKey = (c: CropId): GoodId => `seed:${c}`;
const held = (s: GameState, g: GoodId) => s.silo[g] ?? 0;

function money(delta: number): string {
  const n = Number(Math.abs(delta).toFixed(2));
  return `${delta < 0 ? '−' : '+'}${n}`;
}

/** Player-facing lines describing what a batch did, computed from the before/after states. Pure. */
export function summarizeBatch(
  before: GameState,
  after: GameState,
  done: Action[],
  failed: { action: Action; error: string }[],
): { lines: string[] } {
  const lines: string[] = [];
  const of = <T extends Action['type']>(t: T) => done.filter((a): a is Extract<Action, { type: T }> => a.type === t);

  const harvests = of('harvest');
  if (harvests.length) {
    const gains = crops
      .map((c) => [c, held(after, c) - held(before, c)] as const)
      .filter(([, n]) => n > 0)
      .map(([c, n]) => `+${n} ${cropEmoji(c)} ${cap(c)}`);
    lines.push(`Harvest ${plural(harvests.length, 'tile', 'tiles')}: ${gains.join(', ')}`);
  }
  const clears = of('clear');
  if (clears.length) lines.push(`Clear ${plural(clears.length, 'tile', 'tiles')}`);
  const plants = of('plant');
  if (plants.length) lines.push(`Plant ${plural(plants.length, 'tile', 'tiles')}`);
  const buildsByType = new Map<string, number>();
  for (const a of of('build')) buildsByType.set(a.structure, (buildsByType.get(a.structure) ?? 0) + 1);
  for (const [type, n] of buildsByType) lines.push(`Build ${n} ${config.display.structureEmoji[type as keyof typeof config.display.structureEmoji]} ${type}`);
  const repairs = of('repair');
  if (repairs.length) lines.push(`Repair ${plural(repairs.length, 'structure', 'structures')}`);
  const demolishes = of('demolish');
  if (demolishes.length) lines.push(`Demolish ${plural(demolishes.length, 'structure', 'structures')}`);
  const sells = of('sell');
  if (sells.length) {
    lines.push(`Sell: ${sells.map((a) => `${a.qty} ${cropEmoji(a.good as CropId)} ${cap(a.good)}`).join(', ')}`);
  }

  // Resources spent.
  const seedsUsed = crops.map((c) => [c, held(before, seedKey(c)) - held(after, seedKey(c))] as const).filter(([, n]) => n > 0);
  if (seedsUsed.length) lines.push(`Seeds used: ${seedsUsed.map(([c, n]) => `${n} ${cropEmoji(c)}`).join(', ')}`);
  const parts = (Object.keys(config.display.partName) as GoodId[]).filter((g) => g !== 'repairKit');
  const partsUsed = parts.map((g) => [g, held(before, g) - held(after, g)] as const).filter(([, n]) => n > 0);
  if (partsUsed.length) lines.push(`Parts used: ${partsUsed.map(([g, n]) => `${n} ${config.display.partName[g]}`).join(', ')}`);
  const kitsUsed = held(before, 'repairKit') - held(after, 'repairKit');
  if (kitsUsed > 0) lines.push(`Repair kits used: ${kitsUsed}`);

  // Harvest overflow: units that did not fit, and crops left standing.
  if (harvests.length) {
    const bonus = techModifiers(before).yieldBonus;
    const expected = harvests.reduce((sum, a) => {
      const id = tileAt(before.map, a.x, a.y)?.crop?.id;
      return sum + (id ? config.crops[id].yield + bonus : 0);
    }, 0);
    const gained = crops.reduce((sum, c) => sum + held(after, c) - held(before, c), 0);
    if (expected > gained) lines.push(`${plural(expected - gained, 'unit', 'units')} lost: storage full`);
  }

  // Failures, grouped by reason in first-seen order.
  const groups = new Map<string, number>();
  const leftInField = failed.filter((f) => f.action.type === 'harvest' && f.error === ERR_SILO_FULL).length;
  if (leftInField) lines.push(`${plural(leftInField, 'crop', 'crops')} left in field: storage full`);
  for (const f of failed) {
    if (f.action.type === 'harvest' && f.error === ERR_SILO_FULL) continue;
    groups.set(f.error, (groups.get(f.error) ?? 0) + 1);
  }
  for (const [error, n] of groups) lines.push(`${n} skipped (${error.toLowerCase()})`);

  const cash = after.cash - before.cash;
  if (Math.abs(cash) > 1e-9) lines.push(`Cash ${money(cash)}`);
  return { lines: lines.length ? lines : ['Nothing to do'] };
}
