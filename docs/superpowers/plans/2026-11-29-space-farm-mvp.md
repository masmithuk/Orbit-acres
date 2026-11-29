# Orbit Acres MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable, mobile-first browser game: farm on a tile map, trade on a simulated market, survive auto-battled alien waves, and climb the tech tree to buy the off-planet ticket.

**Architecture:** A pure, deterministic TypeScript core (`src/core`) with no DOM or timers. The UI calls `apply(state, action)` and `tick(state)` and renders the result. Battles are stepwise (`battleStep`). The farm view sits behind an interface so PixiJS can replace it later.

**Tech Stack:** TypeScript (strict), Vite, Vitest, ESLint, Playwright. No UI framework. No runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-space-farm-design.md`

## Global Constraints

- No backend. Static build. Persistence only in `localStorage`.
- `src/core/**` must not import from `src/ui`, `src/view`, or touch `window`, `document`, `Date`, `Math.random`, or timers. All randomness goes through `core/rng.ts`, and the RNG state lives in `GameState`.
- Same seed + same action sequence → identical state (deep-equal).
- All tunable numbers live in `src/core/config.ts`.
- Mobile-first: usable at a 375×667 viewport, with tap targets ≥ 44px.
- The market keys prices by `marketId`. The MVP has one market, `'local'`.
- Mini-games: only the `MiniGame` interface ships.
- `npm run check` runs typecheck + lint + unit + e2e and prints only failures plus a final `CHECK PASS` / `CHECK FAIL`.
- `CLAUDE.md` stays ≤ 60 lines.

## Review Focus

1. **Invalid actions** (planting on wild ground, selling more than you hold, buying without cash, building on an occupied tile). The expected behaviour: `apply` returns `{ ok:false, error }` and leaves the state unchanged. Owned by Task 2/3/5 tests.
2. **Corrupt, old or missing save** in localStorage. The expected behaviour: the game starts a new run and shows a notice. It must not crash. Owned by Task 9.
3. **Aliens with no reachable target** (fully walled farm). Ground units chew the nearest fence on their path and never freeze. Owned by Task 7.
4. **Fast-forward over many days with nothing happening.** It must stop at the next event, and must also stop at the day cap (`config.ffMaxDays`, 30). It never spins forever. Owned by Task 10.
5. **Tab closed mid-wave.** On resume, the battle resolves from the wave-start save, the result is applied, and nothing re-rolls. Owned by Task 9/12.

---

## Shared types (defined in Task 2, `src/core/state.ts`, used everywhere)

```ts
export type CropId = 'spudroot' | 'glowgrain' | 'starberry' | 'voidmelon';
export type GoodId = CropId | `seed:${CropId}` | 'fencePart' | 'turretKit' | 'droneKit' | 'repairKit';
export type StructureType = 'farmhouse' | 'silo' | 'fence' | 'turret' | 'drone';
export type AlienType = 'grunt' | 'flyer' | 'raider';
export type TechId = string;              // ids defined in config.tech
export type MarketId = 'local';

export interface CropPlot { id: CropId; growth: number; ready: boolean; daysReady: number }
export interface Structure { type: StructureType; hp: number }
export interface Tile { kind: 'wild' | 'cleared' | 'plot' | 'structure'; crop?: CropPlot; structure?: Structure }
export interface GameMap { w: number; h: number; tiles: Tile[] }      // index = y*w + x

export interface MarketState { prices: Record<GoodId, number>; shocks: { good: GoodId; mult: number; daysLeft: number }[] }
export interface WaveSpec { day: number; aliens: { type: AlienType; count: number }[] }

export interface GameState {
  version: 1; seed: number; rng: number; day: number; cash: number;
  map: GameMap; silo: Partial<Record<GoodId, number>>;
  markets: Record<MarketId, MarketState>; tech: TechId[];
  nextWave: WaveSpec; battle: BattleState | null;
  status: 'playing' | 'won' | 'lost'; lostReason?: 'farmhouse' | 'bankrupt';
  log: string[];                                   // last 20 player-facing messages
}

export type Action =
  | { type: 'clear'; x: number; y: number }
  | { type: 'plant'; x: number; y: number; crop: CropId }
  | { type: 'harvest'; x: number; y: number }
  | { type: 'build'; x: number; y: number; structure: StructureType }
  | { type: 'demolish'; x: number; y: number }
  | { type: 'buy'; good: GoodId; qty: number }
  | { type: 'sell'; good: GoodId; qty: number }
  | { type: 'research'; tech: TechId }
  | { type: 'buyTicket' }
  | { type: 'panic'; kind: 'flare' | 'neighbour' };

export type Result = { ok: true; state: GameState } | { ok: false; error: string };
export type GameEvent =
  | { kind: 'harvestReady'; x: number; y: number }
  | { kind: 'marketShock'; good: GoodId; mult: number; text: string }
  | { kind: 'waveWarning'; wave: WaveSpec }
  | { kind: 'waveArrived' }
  | { kind: 'cropRotted'; x: number; y: number }
  | { kind: 'gameOver'; reason: 'farmhouse' | 'bankrupt' };
```

`BattleState` is defined in Task 7.

---

### Task 1: Scaffold, check script, RNG

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `src/main.ts` (placeholder), `scripts/check.mjs`, `CLAUDE.md`, `.claude/settings.json` (git guardrail hook), `src/core/rng.ts`, `src/core/config.ts` (empty export shell), `tests/core/rng.test.ts`.

**Interfaces:** Produces `nextFloat(rng: number): [value: number, rng: number]` (mulberry32, value in [0,1)), `nextInt(rng, min, max): [number, number]` (inclusive), and `pick<T>(rng, arr: T[]): [T, number]`.

- [ ] Write test `rng is deterministic`: same seed gives the same 5 values. Different seeds give different first values. `nextInt(r,1,6)` stays within 1..6 over 1000 draws.
- [ ] Run `npx vitest run tests/core/rng.test.ts` → FAIL.
- [ ] Implement `rng.ts` (mulberry32, pure, returns the new state).
- [ ] Run → PASS.
- [ ] `scripts/check.mjs` runs `tsc --noEmit`, `eslint .`, `vitest run`, `playwright test` (skip if no e2e dir yet) in sequence with output captured, prints only failing output, and ends `CHECK PASS`/`CHECK FAIL` (exit code 0/1). `"check": "node scripts/check.mjs"`.
- [ ] ESLint rule: `no-restricted-globals`/`no-restricted-imports` blocking `window`, `document`, `Date`, `Math.random` and imports from `../ui`/`../view` inside `src/core/**`.
- [ ] `.claude/settings.json`: a PreToolUse Bash hook that blocks `git push`, `git reset --hard`, `git clean`, `git branch -D` (equivalent of mattpocock `git-guardrails-claude-code`).
- [ ] `CLAUDE.md` (≤60 lines): commands, core purity rule, spec/plan paths, "run `npm run check` before claiming done".
- [ ] Run `npm run check` → `CHECK PASS`. Commit `chore: scaffold + rng`.

### Task 2: State, map, farming actions, crop growth

**Files:** Create `src/core/state.ts` (shared types above), `src/core/config.ts` (crops, map, start values), `src/core/newGame.ts`, `src/core/farm.ts`, `src/core/apply.ts` (dispatcher), `tests/core/farm.test.ts`.

**Config values:** map 16×16, cleared start area of 4×4 centred (x,y 6..9). Farmhouse at (7,7), silo at (8,7). Start cash 500. Clear cost 20. Crops:

| crop | seed cost | grow days | yield | base price | spoil/day | attraction |
|---|---|---|---|---|---|---|
| spudroot | 5 | 3 | 4 | 6 | 0.02 | 1 |
| glowgrain | 8 | 4 | 5 | 9 | 0.01 | 1 |
| starberry | 15 | 5 | 3 | 30 | 0.05 | 3 |
| voidmelon | 40 | 8 | 2 | 120 | 0.03 | 6 (needs tech `exoticCrops`) |

`rotAfterDays` = 4. These are starting values, to be tuned in balancing.

**Interfaces:** Produces `newGame(seed: number): GameState`, `apply(state, action): Result` (dispatches, and later tasks add cases), `tileAt(map,x,y): Tile | undefined`, and `growCrops(state): { state; events: GameEvent[] }`.

- [ ] Tests:
  - `newGame` has a 16×16 map, 16 non-wild tiles, a farmhouse and a silo.
  - `clear` on wild costs 20 and makes it `cleared`. On non-wild it fails with the state unchanged.
  - `plant` needs a cleared tile and 1 seed in the silo, consumes the seed and makes it a `plot`. Planting with no seed → `{ok:false}`. `voidmelon` without the tech → fail.
  - `growCrops` sets `ready` after `growDays` ticks and emits `harvestReady`. After `rotAfterDays` more days the crop is removed with `cropRotted`.
  - `harvest` on ready adds `yield` to the silo and the tile goes back to `cleared`. Harvest on not-ready fails.
- [ ] Run → FAIL. Implement. Run → PASS. Every failing `apply` returns the original state object. Commit `feat(core): map and farming`.

### Task 3: Market

**Files:** Create `src/core/market.ts`, `tests/core/market.test.ts`. Modify `config.ts` (base prices for all goods, `spread` 0.15, `meanRevert` 0.1, `volatility` 0.08, `shockChancePerDay` 0.1, shock list with text) and `apply.ts` (buy/sell).

**Interfaces:** Produces `stepMarket(state): { state; events }` (per good: `p += meanRevert*(base-p) + volatility*base*(rand*2-1)`, clamped to ≥ 0.2×base, then ×active shock mult), `buyPrice(state, good, marketId='local')` = price×(1+spread/2), and `sellPrice(...)` = price×(1−spread/2).

- [ ] Tests:
  - 1000 steps keep each price within [0.2×base, 3×base], and the mean is within ±25% of base.
  - Same seed → the same price path.
  - A shock applies its multiplier for its duration and then expires.
  - `buy` deducts qty×buyPrice and adds to the silo, and fails if cash is short or the silo is full (capacity is Task 4, so stub it at ∞ here).
  - `sell` fails if you hold less than qty.
  - buy then immediately sell loses money.
- [ ] FAIL → implement → PASS → commit `feat(core): market`.

### Task 4: Storage and spoilage

**Files:** Create `src/core/storage.ts`, `tests/core/storage.test.ts`. Modify `config.ts` (`siloCapacity` 100, +100 per `biggerSilo` tech level) and `apply.ts`/`market.ts` (capacity check on buy and harvest).

**Interfaces:** Produces `siloUsed(state): number` (crops + goods units), `siloCapacity(state): number`, and `spoil(state): state` (each crop qty × (1−spoil/day), floored, deterministic).

- [ ] Tests:
  - Harvest beyond capacity stores only what fits and logs the overflow loss.
  - Buy beyond capacity fails.
  - 10 days of `spoil` on 100 starberry leaves `floor` of the compounding.
  - Seeds and parts don't spoil.
- [ ] FAIL → implement → PASS → commit `feat(core): storage`.

### Task 5: Structures and pathfinding

**Files:** Create `src/core/structures.ts`, `src/core/path.ts`, `tests/core/structures.test.ts`, `tests/core/path.test.ts`. Modify `config.ts` (fence hp 30 cost 1 fencePart, turret hp 40 range 3 dmg 6 cost 1 turretKit, drone hp 20 range 4 dmg 4 anti-air only cost 1 droneKit, farmhouse hp 100, silo hp 60, demolish refund 50%) and `apply.ts` (build/demolish).

**Interfaces:** Produces `build`/`demolish` handlers and `findPath(map, from: [x,y], targets: [x,y][], opts: { passFences: boolean }): [x,y][] | null` (BFS, 4-neighbour). Wild and cleared tiles and plots are walkable. Structures block unless `passFences` is set and the type is fence.

- [ ] Tests:
  - Build needs a cleared tile and the part in the silo, and consumes it. Farmhouse/silo can't be built or demolished.
  - Demolish refunds cash equal to 50% of the part's base price, and the tile becomes cleared.
  - BFS finds the shortest path around a wall.
  - Fully walled → `null` without `passFences`, path through a fence with it.
- [ ] FAIL → implement → PASS → commit `feat(core): structures and pathing`.

### Task 6: Wave schedule and warnings

**Files:** Create `src/core/waves.ts`, `tests/core/waves.test.ts`. Modify `config.ts` (first wave day 6, interval starts 6 and shrinks by 1 every 3 waves to a minimum of 3, `warnDays` 3, base count 3 + 1 per wave, + floor(attraction/10) extra). Mix: grunts always; flyers from wave 3; raiders from wave 4.

**Interfaces:** Produces `farmAttraction(state): number` (sum of planted crop attraction), `planNextWave(state): WaveSpec`, and `checkWave(state): { state; events }`. It emits `waveWarning` when `day === nextWave.day - warnDays`, and `waveArrived` when `day === nextWave.day`.

- [ ] Tests:
  - The first wave is on day 6, warned on day 3.
  - Interval shrinks per the rule and never goes below 3.
  - More voidmelons → more aliens.
  - Deterministic for a seed.
- [ ] FAIL → implement → PASS → commit `feat(core): waves`.

### Task 7: Battle simulation

**Files:** Create `src/core/battle.ts`, `tests/core/battle.test.ts`. Modify `config.ts` (alien hp/speed/dmg: grunt 12/1/4, flyer 8/1/3 ignores fences, raider 15/1/6 targets silo first. Battle max 120 steps. Flare: −30 cash, nearest group retreats. Neighbour: −60 cash, temporary turret at the farmhouse for 20 steps. Each usable once per wave. Farmer: 2 dmg to an adjacent alien per step, starts at the farmhouse).

**Interfaces:**
```ts
export interface Alien { id: number; type: AlienType; x: number; y: number; hp: number; path: [number, number][] }
export interface BattleState { step: number; aliens: Alien[]; used: { flare: boolean; neighbour: boolean };
  losses: { cropsEaten: number; structuresLost: StructureType[]; goodsLost: number; cause: string[] }; done: boolean }
```
Produces `startBattle(state): GameState` (spawns aliens on random edge tiles from the wave spec and sets `battle`), `battleStep(state): GameState`, `resolveBattle(state): GameState` (steps until done), and `panic` handling in `apply` (only while `battle` is set).

Step order: turrets/drones fire (nearest in range, drones only at flyers) → aliens move one tile along their path (re-path if blocked or the target is gone; ground units with a `null` path re-path with `passFences:true` and attack the fence in front) → aliens on a target tile deal dmg (crop: removes it; structure: hp) → farmer hits → dead removed. Done when all aliens are dead, at the max steps (remaining aliens leave), or when the farmhouse hp ≤ 0 (`status:'lost'`, `lostReason:'farmhouse'`).

- [ ] Tests:
  - With no defences, 3 grunts eat crops.
  - A turret ring kills 3 grunts with 0 crops eaten.
  - Flyers ignore fences and only drones/the farmer hurt them.
  - A raider damages the silo, and losing the silo clears the stored goods.
  - A fully walled farm: grunts chew a fence and never freeze (the step count progresses and the battle finishes ≤120).
  - Farmhouse destroyed → lost.
  - Flare usable once, deducts 30.
  - `losses.cause` contains a readable line per loss type (e.g. `"2 flyers, no drones"`).
  - Same seed → identical result.
- [ ] FAIL → implement → PASS → commit `feat(core): battle`.

### Task 8: Tech tree and win

**Files:** Create `src/core/tech.ts`, `tests/core/tech.test.ts`. Modify `config.ts` (12 nodes) and `apply.ts` (research, buyTicket).

Nodes (`id`, cost, requires, effect):
- Farming:
  - `betterSeeds` 150 (+1 yield)
  - `irrigation` 300 ←betterSeeds (grow days −1, min 2)
  - `exoticCrops` 500 ←irrigation (unlock voidmelon)
  - `landSurvey` 250 (clear cost −50%)
- Defence:
  - `reinforcedFence` 200 (fence hp ×2)
  - `turretMk2` 400 ←reinforcedFence (turret dmg +50%)
  - `drones` 300 (unlock drone build)
  - `autoRepair` 500 ←turretMk2 (structures heal 25% of max hp after a wave)
- Trade:
  - `forecast` 200 (exposes next-day trend)
  - `biggerSilo` 250 (+100 cap)
  - `lowFees` 350 ←forecast (spread −1/3)
  - `ticketLicence` 1000 ←lowFees (allows buyTicket)
- `ticketPrice` 5000.

**Interfaces:** Produces `hasTech(state, id): boolean`, `techModifiers(state): { yieldBonus; growDaysDelta; clearCostMult; fenceHpMult; turretDmgMult; spreadMult; siloBonus; autoRepair: boolean; forecast: boolean; drones: boolean; voidmelon: boolean }`. Earlier tasks' code must read their modifiers from here: update the call sites in farm/market/storage/structures/battle.

- [ ] Tests:
  - Research needs prerequisites and cash, and can't be repeated.
  - Each modifier changes the relevant behaviour (one test per modifier).
  - `buyTicket` without the licence fails. With the licence and 5000 → `status:'won'`.
- [ ] FAIL → implement → PASS → commit `feat(core): tech and win`.

### Task 9: Lose, score, save, leaderboard

**Files:** Create `src/core/endgame.ts`, `src/core/save.ts`, `src/core/minigame.ts` (interface only), `tests/core/endgame.test.ts`, `tests/core/save.test.ts`.

**Rules:** Bankrupt = `cash < cheapest seed cost` AND the silo holds no sellable crop AND there are no planted crops AND no tradeable goods worth ≥ the cheapest seed. When true at end of day → `lost`/`bankrupt`. Score (won) = `max(0, 10000 − day×50) + cash`. A lost run records `survivedDays`.

**Interfaces:** Produces:
- `checkBankrupt(state): { state; events }`
- `score(state): number`
- `serialize(state): string`
- `deserialize(raw: string | null): { state: GameState } | { error: 'missing' | 'corrupt' | 'version' }`
- `type Leaderboard = { entries: { score: number; day: number; won: boolean; at: string }[] }` (top 10, sorted)
- `addEntry(lb, entry): Leaderboard`
- `interface MiniGame { run(task: { kind: 'plough' | 'fertilise' | 'cultivate' | 'water'; x: number; y: number }): Promise<{ quality: number }> }` and `miniGameBonus(quality): number` (0.5 → 0, 1 → +0.2, 0 → −0.1)

- [ ] Tests:
  - The bankrupt rule triggers only when all conditions hold.
  - Score formula.
  - serialize→deserialize round-trips deep-equal.
  - Garbage → `corrupt`, `version:2` → `version`, `null` → `missing`.
  - The leaderboard keeps the top 10.
  - `miniGameBonus` values.
- [ ] FAIL → implement → PASS → commit `feat(core): endgame, save, leaderboard`.

### Task 10: Day tick and fast-forward controller

**Files:** Create `src/core/tick.ts`, `src/core/fastForward.ts`, `tests/core/tick.test.ts`. Modify `config.ts` (`ffMaxDays` 30).

**Interfaces:** Produces:
- `tick(state): { state; events: GameEvent[] }`, with order: day+1 → growCrops → spoil → stepMarket → checkWave (on `waveArrived` call `startBattle`) → checkBankrupt.
- `shouldStop(events): boolean`, which stops on any event except `cropRotted`.
- `fastForward(state, maxDays = config.ffMaxDays): { state; events; days }`, which ticks until `shouldStop`, a battle starts, the status ≠ playing, or maxDays.

- [ ] Tests:
  - The tick order is visible in one test (e.g. a crop ready on the same day as a wave → both events, battle set).
  - FF stops on harvestReady.
  - FF stops at 30 days on an idle farm with waves disabled via config override.
  - FF never runs when `battle !== null`.
  - Full determinism: 2 runs of 50 scripted actions + FF from the same seed → deep-equal.
- [ ] FAIL → implement → PASS → commit `feat(core): tick and fast-forward`.

### Task 11: Plan-phase UI

**Files:** Create `src/ui/app.ts`, `src/ui/hud.ts` (day, cash, silo, next-wave countdown), `src/ui/marketPanel.ts`, `src/ui/techPanel.ts`, `src/ui/ticker.ts`, `src/ui/styles.css`, `src/view/FarmView.ts` (interface), `src/view/GridFarmView.ts` (CSS grid). Modify `src/main.ts`.

**Interfaces:**
```ts
export interface FarmView { mount(el: HTMLElement): void; render(state: GameState, battle?: BattleState): void;
  onTileTap(cb: (x: number, y: number) => void): void; destroy(): void }
```
- Store: `app.ts` holds `state`. Every action goes through `apply`. An error shows a toast. Re-render after each change. Autosave after each successful Plan action.
- Tile tap opens a context sheet with the valid actions for that tile only (clear / plant crop ▸ / harvest / build ▸ / demolish).
- Emoji visuals: wild 🌑, cleared ▫️, crops 🥔🌾🍓🍈 (sprout 🌱 until ready), fence 🧱, turret 🔫, drone 🛸, farmhouse 🏠, silo 🛢️, aliens 👾/🦇/🦀. Dark palette.
- Layout at 375px: HUD top, map (scrollable/pinch not needed; 16×16 at ~22px tiles), and bottom tabs Market / Tech / Log, plus a big **Fast-forward ▶▶** button.
- Market panel shows buy/sell per good, with ↑/↓ and the last-change % (and next-day trend if `forecast`).

- [ ] Unit test `ui/contextActions.test.ts`: `actionsForTile(state,x,y)` returns only the valid actions (pure helper in `src/ui/contextActions.ts`).
- [ ] FAIL → implement → PASS.
- [ ] Manual verify: `npm run dev`, at a 375×667 viewport, plant → FF → harvest → sell works. Commit `feat(ui): plan phase`.

### Task 12: Battle UI, results, resume

**Files:** Create `src/ui/battleScreen.ts`, `src/ui/results.ts`, `src/ui/startScreen.ts` (New / Continue / Leaderboard). Modify `app.ts`.

- When FF returns with `battle` set: write a **wave-start save**, show the battle overlay, call `battleStep` every 200ms (×2 speed toggle), and render alien positions. Flare/Neighbour buttons dispatch `panic` and are disabled when used or unaffordable.
- On `battle.done`: show results (crops eaten, structures lost, goods lost, `cause` lines), apply `autoRepair`, plan the next wave, clear `battle` and autosave.
- On boot: if the saved state has `battle !== null` → `resolveBattle`, show the results with the note "Wave finished while you were away", then save.
- Won/lost screen: score, add to the leaderboard, New run.
- Corrupt/version save → "Save couldn't be loaded, starting fresh" and a new game.

- [ ] Unit test `ui/resume.test.ts`: `bootState(raw)` returns the resolved state + `resumedBattle:true` for a mid-wave save, a new game + notice for corrupt, and the loaded state for normal.
- [ ] FAIL → implement → PASS. Commit `feat(ui): battle, results, resume`.

### Task 13: E2E smoke, build, deploy

**Files:** Create `playwright.config.ts` (mobile viewport 375×667, `webServer: vite preview`), `e2e/smoke.spec.ts`, `README.md` (play/dev/check commands). Add `window.__seed` override via `?seed=` query param, read in `main.ts` only.

- [ ] Write `smoke.spec.ts`: open `/?seed=42` → New game → clear a tile → buy 1 spudroot seed → plant → FF until harvest → harvest → sell → FF to the wave → the battle overlay shows → it finishes → the results show → reload → Continue restores the same day and cash.
- [ ] Run `npm run check` → `CHECK PASS`.
- [ ] `npm run build` creates `dist/` as a static site. Publish `dist` as a preview for phone UAT.
- [ ] Commit `test: e2e smoke + build`.
