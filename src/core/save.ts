import { config } from './config';
import { openEnvelope, sealEnvelope } from './envelope';
import { findSupplier } from './market';
import type { GameState, GoodId, SupplierId } from './state';

export const serialize = (state: GameState): string => sealEnvelope(JSON.stringify(state));

/** Legacy plain-JSON saves start with '{'; everything else must be a valid envelope. */
function unwrap(raw: string): string | null {
  return raw.startsWith('{') ? raw : openEnvelope(raw);
}

function validOrder(o: unknown): boolean {
  if (typeof o !== 'object' || o === null) return false;
  const x = o as Record<string, unknown>;
  return (
    typeof x.id === 'number' && Number.isInteger(x.qty) && (x.qty as number) > 0 && Number.isFinite(x.arrivesDay) && Number.isFinite(x.paid) &&
    typeof x.supplier === 'string' && findSupplier(x.supplier as SupplierId) !== undefined &&
    typeof x.good === 'string' && Object.hasOwn(config.market.basePrices, x.good)
  );
}

export type LoadResult = { state: GameState } | { error: 'missing' | 'corrupt' | 'version' | 'tampered' };

export function deserialize(raw: string | null): LoadResult {
  if (raw === null) return { error: 'missing' };
  const text = unwrap(raw);
  if (text === null) return { error: 'tampered' };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'corrupt' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { error: 'corrupt' };
  const d = data as Omit<Partial<GameState>, 'version'> & { version?: number };
  const isObj = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (d.version !== 1 && d.version !== 2) return { error: 'version' };
  const local = (d.markets as Partial<GameState['markets']> | undefined)?.local;
  if (!Array.isArray(d.map?.tiles) || typeof d.day !== 'number') return { error: 'corrupt' };
  if (
    typeof d.cash !== 'number' ||
    !isObj(d.silo) ||
    !isObj(d.markets) ||
    !Array.isArray(d.tech) ||
    !isObj(d.nextWave) ||
    typeof (d.nextWave as Partial<GameState['nextWave']>).day !== 'number' ||
    typeof (d.nextWave as Partial<GameState['nextWave']>).index !== 'number' ||
    d.battle === undefined ||
    (d.battle !== null && !isObj(d.battle)) ||
    !isObj(local) ||
    !isObj(local?.prices) ||
    typeof d.status !== 'string' ||
    (d.version === 2 && (!Array.isArray(d.orders) || !d.orders.every(validOrder) || typeof d.nextOrderId !== 'number')) ||
    !d.map.tiles.every(isObj)
  ) {
    return { error: 'corrupt' };
  }
  if (d.version === 1) data = { ...d, version: 2, orders: [], nextOrderId: 1 };
  return { state: withShots(withAllPrices(data as GameState)) };
}

/** Saves from before attack animations have no `battle.shots` / `battle.fled`; anything malformed becomes []. */
function withShots(s: GameState): GameState {
  const b = s.battle;
  if (!b || (Array.isArray(b.shots) && Array.isArray(b.fled))) return s;
  return { ...s, battle: { ...b, shots: Array.isArray(b.shots) ? b.shots : [], fled: Array.isArray(b.fled) ? b.fled : [] } };
}

/**
 * Every good gets a usable local price: missing ones (e.g. a good added after the save) and saved
 * values that are not finite numbers fall back to the base price.
 */
function withAllPrices(s: GameState): GameState {
  const local = s.markets.local;
  const saved = local.prices as Record<string, unknown>;
  const prices = { ...config.market.basePrices };
  for (const good of Object.keys(prices) as GoodId[]) {
    const v = saved[good];
    if (typeof v === 'number' && Number.isFinite(v)) prices[good] = v;
  }
  return { ...s, markets: { ...s.markets, local: { ...local, prices } } };
}

export interface LeaderboardEntry { score: number; day: number; won: boolean; at: string }
export interface Leaderboard { entries: LeaderboardEntry[] }

/** Top-N by score desc, then fewer days, then earlier insertion. `at` is supplied by the caller. */
export function addEntry(lb: Leaderboard, entry: LeaderboardEntry): Leaderboard {
  const entries = [...lb.entries, entry]
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.score - a.e.score || a.e.day - b.e.day || a.i - b.i)
    .slice(0, config.leaderboardSize)
    .map((x) => x.e);
  return { entries };
}

export const serializeLeaderboard = (lb: Leaderboard): string => sealEnvelope(JSON.stringify(lb));

/** Empty on missing, tampered or malformed data (legacy plain-JSON boards still load once). */
export function deserializeLeaderboard(raw: string | null): Leaderboard {
  const text = raw === null ? null : unwrap(raw);
  if (text !== null) {
    try {
      const entries = (JSON.parse(text) as Leaderboard | null)?.entries;
      if (Array.isArray(entries)) {
        return { entries: entries.filter((e) => typeof e?.score === 'number' && typeof e?.day === 'number') };
      }
    } catch {
      /* fall through */
    }
  }
  return { entries: [] };
}
