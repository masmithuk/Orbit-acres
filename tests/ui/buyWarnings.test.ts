import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { config } from '../../src/core/config';
import { TECH_GATED_GOODS } from '../../src/core/tech';
import { buyWarnings, tradeOnly, needsResearch } from '../../src/ui/buyWarnings';
import type { CropId, GoodId } from '../../src/core/state';

const crops = Object.keys(config.crops) as CropId[];

describe('buyWarnings', () => {
  const s = newGame(1);
  it.each(crops)('crop %s: harvested-crop warning naming its seed', (c) => {
    const w = buyWarnings(s, c);
    expect(w).toHaveLength(2);
    expect(w[1]).toBe(`Spoils about ${Math.round(config.crops[c].spoilPerDay * 100)}%/day in storage.`);
    expect(w[0]).toMatch(/^Harvested crop: can't be planted\. Buy 🌱 \w+ seed to plant — this is for trading\.$/);
    expect(w[0]).toContain(`${c.charAt(0).toUpperCase()}${c.slice(1)} seed`);
    expect(tradeOnly(c)).toBe(true);
  });
  it('voidmelon seed needs Exotic crops research until researched', () => {
    expect(buyWarnings(s, 'seed:voidmelon')).toEqual(['Needs Exotic crops research to plant.']);
    expect(needsResearch(s, 'seed:voidmelon')).toBe(true);
    const done = { ...s, tech: ['exoticCrops'] };
    expect(buyWarnings(done, 'seed:voidmelon')).toEqual([]);
    expect(needsResearch(done, 'seed:voidmelon')).toBe(false);
  });
  it('drone kit needs Drones research until researched', () => {
    expect(buyWarnings(s, 'droneKit')).toEqual(['Needs Drones research to build.']);
    expect(buyWarnings({ ...s, tech: ['drones'] }, 'droneKit')).toEqual([]);
  });
  it('ungated goods have no warnings', () => {
    for (const g of ['seed:spudroot', 'fencePart', 'turretKit', 'repairKit'] as GoodId[]) {
      expect(buyWarnings(s, g)).toEqual([]);
      expect(needsResearch(s, g)).toBe(false);
      expect(tradeOnly(g)).toBe(false);
    }
  });
  it('the gating table covers the known tech-gated uses and warns for every entry when tech is missing', () => {
    expect(Object.keys(TECH_GATED_GOODS).sort()).toEqual(['droneKit', 'seed:voidmelon']);
    for (const good of Object.keys(TECH_GATED_GOODS) as GoodId[]) {
      expect(buyWarnings(s, good).length).toBeGreaterThan(0);
      expect(needsResearch(s, good)).toBe(true);
    }
  });
});
