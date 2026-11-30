import { config } from './config';
import { inLandingZone, tileAt } from './farm';
import type { XY } from './path';
import { pick } from './rng';
import { heldUnits, siloCapacity, trimSilo } from './storage';
import { levelOf, towerStats } from './structures';
import type {
  Action,
  Alien,
  AlienType,
  BattleLossEvent,
  BattleState,
  GameMap,
  GameState,
  Result,
  Shot,
  StructureType,
  Tile,
} from './state';
import { hasValidTarget, manhattan, retarget, stepToward, targetKindFor } from './battle/targeting';

const ALIEN_ORDER: AlienType[] = ['grunt', 'flyer', 'raider'];
const STRUCTURE_ORDER: StructureType[] = ['farmhouse', 'silo', 'fence', 'turret', 'drone'];

function farmhouseAt(map: GameMap): XY | null {
  const i = map.tiles.findIndex((t) => t.structure?.type === 'farmhouse');
  return i < 0 ? null : [i % map.w, Math.floor(i / map.w)];
}

/** Structures an alien can spawn on when every landing-zone tile is built over ("breach" spawn). */
const BREACHABLE: StructureType[] = ['fence', 'turret', 'drone'];

/**
 * Spawns `state.nextWave` on distinct random non-structure Landing zone tiles and sets `battle`.
 * Nothing can be built there, but old saves may still hold structures on the ring: with no free
 * ring tile, aliens spawn on ring fences/turrets/drones (breach spawn) and ground aliens attack
 * that structure first. With neither, nothing spawns and the first step ends the battle as repelled.
 */
export function startBattle(state: GameState): GameState {
  const { w, tiles } = state.map;
  const edges = tiles.map((_, i) => i).filter((i) => inLandingZone(state.map, i % w, Math.floor(i / w)));
  const free = edges.filter((i) => tiles[i]?.kind !== 'structure');
  const breach = edges.filter((i) => {
    const s = tiles[i]?.structure;
    return s !== undefined && BREACHABLE.includes(s.type);
  });
  const allEdges = free.length > 0 ? free : breach;
  let pool = allEdges.slice();
  let rng = state.rng;
  const aliens: Alien[] = [];
  const spawned: Partial<Record<AlienType, number>> = {};
  for (const { type, count } of state.nextWave.aliens) {
    if (allEdges.length === 0) break;
    spawned[type] = (spawned[type] ?? 0) + count;
    for (let n = 0; n < count; n++) {
      if (pool.length === 0) pool = allEdges.slice(); // more aliens than edge tiles: allow sharing
      let i: number;
      [i, rng] = pick(rng, pool);
      pool = pool.filter((p) => p !== i);
      const hp = config.aliens[type].hp;
      aliens.push({ id: aliens.length + 1, type, x: i % w, y: Math.floor(i / w), hp, path: [] });
    }
  }
  const [fx, fy] = farmhouseAt(state.map) ?? [config.farmhouse.x, config.farmhouse.y];
  const battle: BattleState = {
    step: 0,
    aliens,
    used: { flare: false, neighbour: false },
    losses: { cropsEaten: 0, structuresLost: [], goodsLost: 0, cause: [] },
    done: false,
    farmer: { x: fx, y: fy },
    neighbourStepsLeft: 0,
    tally: { spawned, events: [] },
    shots: [],
    fled: [],
  };
  return { ...state, rng, battle };
}

/** Working copy for one step. Every object reachable from it is fresh, so mutating it is safe. */
interface Sim {
  map: GameMap;
  aliens: Alien[];
  b: BattleState;
  state: GameState;
}

const alive = (sim: Sim) => sim.aliens.filter((a) => a.hp > 0);

function setTile(sim: Sim, x: number, y: number, t: Tile) {
  sim.map.tiles[y * sim.map.w + x] = t;
}

function recordLoss(sim: Sim, e: BattleLossEvent) {
  sim.b.tally.events.push(e);
}

function damageStructure(sim: Sim, x: number, y: number, dmg: number, by: AlienType) {
  const t = tileAt(sim.map, x, y);
  const s = t?.structure;
  if (!s) return;
  const hp = s.hp - dmg;
  if (hp > 0) {
    setTile(sim, x, y, { ...t, structure: { ...s, hp } });
    return;
  }
  setTile(sim, x, y, { kind: 'cleared' });
  sim.b.losses.structuresLost.push(s.type);
  const event: BattleLossEvent = { kind: s.type, by };
  if (s.type === 'silo') {
    const trimmed = trimSilo(sim.state.silo, siloCapacity({ ...sim.state, map: sim.map }));
    sim.b.losses.goodsLost += trimmed.lost;
    sim.state = { ...sim.state, silo: trimmed.silo };
    event.goodsLost = trimmed.lost;
    event.goodsKept = heldUnits(trimmed.silo);
  }
  recordLoss(sim, event);
  if (s.type === 'farmhouse') {
    sim.state = { ...sim.state, status: 'lost', lostReason: 'farmhouse' };
    sim.b.done = true;
  }
}

function hit(sim: Sim, from: XY, target: Alien, dmg: number, kind: Shot['kind']) {
  target.hp -= dmg;
  sim.b.shots.push({ from: [from[0], from[1]], to: [target.x, target.y], kind, targetId: target.id, killed: target.hp <= 0 });
}

/** Hits the nearest alien in range (dx²+dy² <= range², ties by id) matching `canHit`. */
function shoot(sim: Sim, from: XY, range: number, dmg: number, kind: Shot['kind'], canHit: (a: Alien) => boolean): boolean {
  let best: Alien | null = null;
  let bestD = Infinity;
  for (const a of alive(sim)) {
    if (!canHit(a)) continue;
    const d = (a.x - from[0]) ** 2 + (a.y - from[1]) ** 2;
    if (d <= range * range && d < bestD) {
      best = a;
      bestD = d;
    }
  }
  if (best) hit(sim, from, best, dmg, kind);
  return best !== null;
}

function fire(sim: Sim) {
  const flies = (a: Alien) => config.aliens[a.type].flies;
  sim.map.tiles.forEach((t, i) => {
    const s = t.structure;
    if (!s) return;
    const st = towerStats(sim.state, s.type, levelOf(s));
    if (!st) return;
    const kind = s.type === 'drone' ? 'drone' : 'turret';
    const at: XY = [i % sim.map.w, Math.floor(i / sim.map.w)];
    if (shoot(sim, at, st.range, st.dmg, kind, (a) => flies(a) === st.antiAir)) return;
    // Ground towers with flak: no walker in range, so shoot a flyer at reduced damage.
    if (st.airDmg > 0) shoot(sim, at, st.range, st.airDmg, kind, flies);
  });
  if (sim.b.neighbourStepsLeft > 0) {
    const fh = farmhouseAt(sim.map);
    const turret = config.structures.turret;
    if (fh && turret.range !== undefined && turret.dmg !== undefined) {
      shoot(sim, fh, turret.range, turret.dmg, 'neighbour', () => true);
    }
    sim.b.neighbourStepsLeft -= 1;
  }
}

/** One tile of movement (or one fence bite) for alien `a`. */
function advance(sim: Sim, a: Alien) {
  const cfg = config.aliens[a.type];
  const here = tileAt(sim.map, a.x, a.y)?.structure;
  if (!cfg.flies && here && BREACHABLE.includes(here.type)) {
    // Breach spawn: a ground alien standing on a defence attacks it until it falls.
    a.path = [];
    damageStructure(sim, a.x, a.y, cfg.dmg, a.type);
    return;
  }
  if (!hasValidTarget(sim.map, a)) a.path = retarget(sim.map, a);
  for (let attempt = 0; attempt < 2; attempt++) {
    const next = a.path[0];
    if (!next) return;
    const t = tileAt(sim.map, next[0], next[1]);
    const isTarget = a.path.length === 1;
    if (!cfg.flies && t?.kind === 'structure' && !isTarget) {
      if (t.structure?.type === 'fence') {
        damageStructure(sim, next[0], next[1], cfg.dmg, a.type);
        return;
      }
      a.path = retarget(sim.map, a); // blocked by a non-fence structure
      continue;
    }
    [a.x, a.y] = next;
    a.path = a.path.slice(1);
    return;
  }
}

function attackTargets(sim: Sim) {
  for (const a of alive(sim)) {
    if (sim.b.done) return;
    if (a.path.length > 0) continue;
    const t = tileAt(sim.map, a.x, a.y);
    const kind = targetKindFor(a.type, t);
    if (kind === 'crop') {
      setTile(sim, a.x, a.y, { kind: 'cleared' });
      sim.b.losses.cropsEaten += 1;
      recordLoss(sim, { kind: 'crop', by: a.type });
      a.ate = (a.ate ?? 0) + 1;
      const cap = config.aliens[a.type].eatsThenLeaves;
      if (cap !== undefined && a.ate >= cap) {
        a.hp = 0; // leaves with a full belly
        sim.b.fled.push(a.id);
      }
    } else if (kind) {
      damageStructure(sim, a.x, a.y, config.aliens[a.type].dmg, a.type);
    }
  }
}

function farmerActs(sim: Sim) {
  const f = config.battle.farmer;
  const pos: XY = [sim.b.farmer.x, sim.b.farmer.y];
  let nearest: Alien | null = null;
  for (const a of alive(sim)) {
    if (!nearest || manhattan(pos, [a.x, a.y]) < manhattan(pos, [nearest.x, nearest.y])) nearest = a;
  }
  if (!nearest) return;
  const [x, y] = stepToward(pos, [nearest.x, nearest.y]);
  sim.b.farmer = { x, y };
  const victim = alive(sim).find((a) => manhattan([x, y], [a.x, a.y]) <= f.reach);
  if (victim) hit(sim, [x, y], victim, f.dmg, 'farmer');
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const culprits = (events: BattleLossEvent[]) =>
  ALIEN_ORDER.filter((t) => events.some((e) => e.by === t))
    .map((t) => `${t}s`)
    .join(', ');

/** One readable line per loss kind. */
export function describeLosses(b: BattleState, map: GameMap): string[] {
  const events = b.tally.events;
  const lines: string[] = [];
  const crops = events.filter((e) => e.kind === 'crop');
  if (crops.length) lines.push(`${plural(crops.length, 'crop')} eaten (${culprits(crops)})`);
  for (const type of STRUCTURE_ORDER) {
    const evs = events.filter((e) => e.kind === type);
    if (!evs.length) continue;
    const what = evs.length === 1 ? type[0]?.toUpperCase() + type.slice(1) : plural(evs.length, type);
    const goods = evs.reduce((n, e) => n + (e.goodsLost ?? 0), 0);
    lines.push(`${what} destroyed by ${culprits(evs)}${type === 'silo' ? `: ${goods} goods lost` : ''}`);
  }
  const hasDrone = map.tiles.some((t) => t.structure?.type === 'drone');
  if (!hasDrone && events.some((e) => e.by === 'flyer')) {
    lines.push(`${plural(b.tally.spawned.flyer ?? 0, 'flyer')}, no drones`);
  }
  return lines;
}

/**
 * One battle step: defences fire → aliens move → aliens on their target deal damage
 * → farmer moves and hits → dead removed → end checks. No-op without an active battle.
 */
export function battleStep(state: GameState): GameState {
  const prev = state.battle;
  if (!prev || prev.done) return state;
  const sim: Sim = {
    state,
    map: { ...state.map, tiles: state.map.tiles.slice() },
    aliens: prev.aliens.map((a) => ({ ...a })),
    b: {
      ...prev,
      used: { ...prev.used },
      losses: { ...prev.losses, structuresLost: prev.losses.structuresLost.slice(), cause: prev.losses.cause.slice() },
      farmer: { ...prev.farmer },
      tally: { spawned: { ...prev.tally.spawned }, events: prev.tally.events.slice() },
      shots: [],
      fled: [],
    },
  };
  fire(sim);
  for (const a of alive(sim)) for (let n = 0; n < config.aliens[a.type].speed && !sim.b.done; n++) advance(sim, a);
  attackTargets(sim);
  if (!sim.b.done) farmerActs(sim);
  const b = sim.b;
  b.aliens = alive(sim);
  b.step += 1;
  if (b.aliens.length === 0 || b.step >= config.battle.maxSteps) {
    b.aliens = []; // at the step limit the remaining aliens leave
    b.done = true;
  }
  if (b.done) b.losses.cause = describeLosses(b, sim.map);
  return { ...sim.state, map: sim.map, battle: b };
}

/** Steps until the battle is done. */
export function resolveBattle(state: GameState): GameState {
  let s = state;
  while (s.battle && !s.battle.done) s = battleStep(s);
  return s;
}

/** Panic buttons: each once per wave, only during an unfinished battle. */
export function panic(state: GameState, a: Extract<Action, { type: 'panic' }>): Result {
  const b = state.battle;
  if (!b || b.done) return { ok: false, error: 'No battle in progress' };
  if (b.used[a.kind]) return { ok: false, error: 'Already used this wave' };
  const cfg = config.battle[a.kind];
  if (state.cash < cfg.cost) return { ok: false, error: 'Not enough cash' };
  const used = { ...b.used, [a.kind]: true };
  let battle: BattleState;
  if (a.kind === 'flare') {
    const fh = farmhouseAt(state.map) ?? [config.farmhouse.x, config.farmhouse.y];
    const leaving = new Set(
      [...b.aliens]
        .sort((p, q) => manhattan([p.x, p.y], fh) - manhattan([q.x, q.y], fh) || p.id - q.id)
        .slice(0, config.battle.flare.count)
        .map((x) => x.id),
    );
    battle = { ...b, used, aliens: b.aliens.filter((x) => !leaving.has(x.id)), fled: [...leaving] };
  } else {
    battle = { ...b, used, neighbourStepsLeft: config.battle.neighbour.steps };
  }
  return { ok: true, state: { ...state, cash: state.cash - cfg.cost, battle } };
}

