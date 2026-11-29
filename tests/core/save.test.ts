import { describe, it, expect } from 'vitest';
import { newGame } from '../../src/core/newGame';
import { deserialize, serialize } from '../../src/core/save';
import { addEntry, deserializeLeaderboard, serializeLeaderboard, type Leaderboard } from '../../src/core/save';
import { sealEnvelope } from '../../src/core/envelope';
import { miniGameBonus } from '../../src/core/minigame';

describe('save', () => {
  it('round-trips deep-equal', () => {
    const s = newGame(42);
    expect(deserialize(serialize(s))).toEqual({ state: s });
  });
  it('null is missing', () => expect(deserialize(null)).toEqual({ error: 'missing' }));
  it('garbage is corrupt', () => {
    for (const raw of ['{', JSON.stringify({ version: 1, day: 1 }),
      JSON.stringify({ version: 1, map: { tiles: [] } }), JSON.stringify({ version: 1, day: 1, map: {} })]) {
      expect(deserialize(raw)).toEqual({ error: 'corrupt' });
    }
  });
  it('an object without a version is version', () => expect(deserialize('{}')).toEqual({ error: 'version' }));
  it('wrong version is version', () => {
    const s = { ...newGame(1), version: 3 };
    expect(deserialize(JSON.stringify(s))).toEqual({ error: 'version' });
    const noVer = JSON.parse(JSON.stringify(newGame(1)));
    delete noVer.version;
    expect(deserialize(JSON.stringify(noVer))).toEqual({ error: 'version' });
  });
});

describe('leaderboard', () => {
  const e = (score: number, day: number, at = 't') => ({ score, day, won: true, at });
  it('keeps top 10 sorted by score desc', () => {
    let lb: Leaderboard = { entries: [] };
    for (let i = 0; i < 15; i++) lb = addEntry(lb, e(i * 10, 5));
    expect(lb.entries).toHaveLength(10);
    expect(lb.entries.map((x) => x.score)).toEqual([140, 130, 120, 110, 100, 90, 80, 70, 60, 50]);
  });
  it('ties: fewer days first, then earlier insertion; does not mutate', () => {
    const base: Leaderboard = { entries: [e(100, 9, 'a')] };
    let lb = addEntry(base, e(100, 5, 'b'));
    lb = addEntry(lb, e(100, 5, 'c'));
    expect(lb.entries.map((x) => x.at)).toEqual(['b', 'c', 'a']);
    expect(base.entries).toHaveLength(1);
  });
  it('records lost runs', () => {
    const lb = addEntry({ entries: [] }, { score: 0, day: 12, won: false, at: 'x' });
    expect(lb.entries[0]).toEqual({ score: 0, day: 12, won: false, at: 'x' });
  });
});

describe('miniGameBonus', () => {
  it('is linear through the anchors', () => {
    expect(miniGameBonus(0)).toBeCloseTo(-0.1);
    expect(miniGameBonus(0.25)).toBeCloseTo(-0.05);
    expect(miniGameBonus(0.5)).toBe(0);
    expect(miniGameBonus(0.75)).toBeCloseTo(0.1);
    expect(miniGameBonus(1)).toBeCloseTo(0.2);
  });
  it('clamps quality to [0,1]', () => {
    expect(miniGameBonus(-3)).toBeCloseTo(-0.1);
    expect(miniGameBonus(7)).toBeCloseTo(0.2);
  });
});

describe('deserialize hardening', () => {
  const base = () => JSON.parse(JSON.stringify(newGame(3))) as Record<string, unknown>;
  const corrupt = (mut: (d: Record<string, unknown>) => void) => {
    const d = base();
    mut(d);
    expect(deserialize(JSON.stringify(d))).toEqual({ error: 'corrupt' });
  };
  it('rejects bad cash', () => corrupt((d) => (d.cash = 'lots')));
  it('rejects bad silo', () => { corrupt((d) => delete d.silo); corrupt((d) => (d.silo = null)); });
  it('rejects bad markets', () => { corrupt((d) => delete d.markets); corrupt((d) => (d.markets = 5)); });
  it('rejects bad tech', () => corrupt((d) => (d.tech = {})));
  it('rejects bad nextWave', () => { corrupt((d) => delete d.nextWave); corrupt((d) => (d.nextWave = 'x')); });
  it('rejects bad status', () => corrupt((d) => (d.status = 3)));
  it('rejects non-object tiles', () => {
    corrupt((d) => ((d.map as { tiles: unknown[] }).tiles[3] = null));
    corrupt((d) => ((d.map as { tiles: unknown[] }).tiles[0] = 7));
  });
  it('reports version before any other validation failure', () => {
    const d = base();
    d.version = 3;
    expect(deserialize(JSON.stringify(d))).toEqual({ error: 'version' });
    d.cash = 'lots';
    delete d.silo;
    expect(deserialize(JSON.stringify(d))).toEqual({ error: 'version' });
    expect(deserialize(JSON.stringify({ version: 3 }))).toEqual({ error: 'version' });
    expect(deserialize(JSON.stringify({ version: 3, day: 1, map: { tiles: [] } }))).toEqual({ error: 'version' });
  });
  it('rejects bad nextWave fields', () => {
    corrupt((d) => (d.nextWave = { index: 1, aliens: [] }));
    corrupt((d) => (d.nextWave = { day: 'x', index: 1, aliens: [] }));
    corrupt((d) => (d.nextWave = { day: 5, aliens: [] }));
  });
  it('rejects bad battle', () => {
    corrupt((d) => (d.battle = 5));
    corrupt((d) => delete d.battle);
    corrupt((d) => (d.battle = []));
  });
  it('rejects bad local market', () => {
    corrupt((d) => (d.markets = {}));
    corrupt((d) => (d.markets = { local: 3 }));
    corrupt((d) => (d.markets = { local: {} }));
    corrupt((d) => (d.markets = { local: { prices: null } }));
  });
  it('rejects orders with a non-positive-integer qty or unknown supplier', () => {
    const order = { id: 1, good: 'fencePart', qty: 2, supplier: 'kepler', arrivesDay: 5, paid: 10 };
    const withOrder = (o: object) => (d: Record<string, unknown>) => (d.orders = [o]);
    for (const qty of [0, -1, 1.5, NaN]) corrupt(withOrder({ ...order, qty }));
    corrupt(withOrder({ ...order, supplier: 'nope' }));
    corrupt(withOrder({ ...order, arrivesDay: 'x' }));
    corrupt(withOrder({ ...order, paid: '5' }));
    const d = base();
    d.orders = [order];
    expect('state' in deserialize(JSON.stringify(d))).toBe(true);
  });
});

describe('tamper-resistant saves', () => {
  const parts = () => serialize(newGame(5)).split('.') as [string, string, string];

  it('writes OA1.<payload>.<checksum> and round-trips', () => {
    const s = newGame(5);
    const raw = serialize(s);
    expect(raw).toMatch(/^OA1\.[A-Za-z0-9_-]+\.[0-9a-z]+$/);
    expect(deserialize(raw)).toEqual({ state: s });
  });
  it('one-char edit in the payload is tampered', () => {
    const [p, pl, ck] = parts();
    const i = Math.floor(pl.length / 2);
    const edited = pl.slice(0, i) + (pl[i] === 'A' ? 'B' : 'A') + pl.slice(i + 1);
    expect(deserialize(`${p}.${edited}.${ck}`)).toEqual({ error: 'tampered' });
  });
  it('edited checksum is tampered', () => {
    const [p, pl, ck] = parts();
    expect(deserialize(`${p}.${pl}.${ck.slice(0, -1)}${ck.endsWith('0') ? '1' : '0'}`)).toEqual({ error: 'tampered' });
  });
  it('base64 garbage and malformed envelopes are tampered', () => {
    for (const raw of ['not json', 'null', '42', '[]', 'OA1.%%%.0', 'OA1.e30', 'OA1.e30.zz.zz', 'e30=', 'QUJD']) {
      expect(deserialize(raw)).toEqual({ error: 'tampered' });
    }
  });
  it('a correctly sealed but non-JSON payload is corrupt', () => {
    expect(deserialize(sealEnvelope('not json'))).toEqual({ error: 'corrupt' });
  });
  it('legacy plain-JSON saves still load', () => {
    const s = newGame(5);
    expect(deserialize(JSON.stringify(s))).toEqual({ state: s });
  });
});

describe('leaderboard envelope', () => {
  const lb: Leaderboard = { entries: [{ score: 10, day: 3, won: true, at: 'a🥔' }] };
  it('round-trips', () => {
    const raw = serializeLeaderboard(lb);
    expect(raw.startsWith('OA1.')).toBe(true);
    expect(deserializeLeaderboard(raw)).toEqual(lb);
  });
  it('tampered, malformed, missing or garbage resets to empty without throwing', () => {
    const [p, pl, ck] = serializeLeaderboard(lb).split('.') as [string, string, string];
    for (const raw of [`${p}.${pl}.${ck.slice(0, -1)}${ck.endsWith('0') ? '1' : '0'}`, 'OA1.zzz.1', 'junk', '', null, sealEnvelope('{"entries":5}')]) {
      expect(deserializeLeaderboard(raw)).toEqual({ entries: [] });
    }
  });
  it('legacy plain JSON leaderboard loads, dropping bad entries', () => {
    expect(deserializeLeaderboard(JSON.stringify({ entries: [lb.entries[0], { score: 'x' }] }))).toEqual(lb);
  });
});
