import { describe, it, expect } from 'vitest';
import { config } from '../../src/core/config';
import { goodLabel } from '../../src/ui/labels';
import { ERR_SILO_FULL } from '../../src/core/storage';
import type { GoodId } from '../../src/core/state';

describe('part labels derive from config.display.partName', () => {
  it('capitalised, same emoji', () => {
    expect(goodLabel('turretKit')).toBe('🔫 Turret kit');
    for (const g of Object.keys(config.display.partName) as GoodId[]) {
      expect(goodLabel(g).toLowerCase()).toBe(config.display.partName[g]);
    }
  });
});
describe('shared error constant', () => {
  it('is the exact player-facing text', () => expect(ERR_SILO_FULL).toBe('Silo full'));
});
