# Orbit Acres — Design

Date: 2026-11-29 · Status: draft for approval

## Name

Orbit Acres (domain: orbit-acres, confirmed available by the player 2026-11-29).

## Intent

A casual browser trading-and-farming game. You are a simple farmer on a frontier planet, in debt to the Colony Company. You grow crops, trade on a simulated intergalactic market, build defences against aliens who want to eat you and your crop, and climb a tech tree until you can buy a ticket off-planet.

Why: built for fun by a dad with little free time. It must work as a 5-minute "pick up, play a cycle, put down" game and as a long sit-down session. The MVP comes first; animations and a rich galactic-corp look come later.

Success: it's fun to play on a phone in short bursts, runs never feel lost to a closed tab, and losses feel earned (you can see why).

## Goals (MVP)

- A calm, paused planning phase, then fast-forward until something needs the player.
- A simulated market where prices move, so buying and selling timing matters.
- Alien waves that play out automatically against the player's defences.
- A tech tree that leads to a clear win: buy the off-planet ticket.
- Auto-save, with resume anytime.
- A local "best runs" leaderboard.

## Non-goals (MVP)

- An online leaderboard or any backend.
- Mini-games. Leave a slot for them (see below) but build none.
- Rich animation, sprites, particles. Simple visuals are fine.
- Sound, multiplayer, accounts.
- A player-driven economy. The player's sales don't move prices in the MVP.

## Anti-goals (a failure even if it works)

- Forcing long sessions, or having no safe stopping point.
- Losing progress when the tab closes.
- Aim-and-shoot action combat. The player explicitly doesn't want it.
- Mandatory mini-games.
- Battles that feel random or unfair, with no visible reason for a loss.

## Constraints

- Runs in a browser. Mobile-first (played on a phone), and works on desktop.
- No backend. Static hosting only. Saves in localStorage.
- TypeScript, built with Vite.

## Approaches considered

| | Approach | Verdict |
|---|---|---|
| A | Plain TypeScript. HTML/CSS UI. Pure-TS game core with no rendering. Farm as a CSS grid. A canvas slot reserved for later mini-games and animations (PixiJS when needed). | **Chosen.** Fastest to a playable MVP, uses the player's own front-end skills, and the separate core makes fast-forward, saves, tests and balancing easy. Pixi can replace the farm view later without a rewrite. |
| B | HTML UI + PixiJS canvas farm from day one. | Rejected for now. Setup cost before anything is playable. Reachable later from A. |
| C | Full engine (Phaser). | Rejected. The game is mostly menus and numbers, and engine UI fights that. |

## Core loop

1. **Plan (paused, no time limit):** plant, harvest, buy and sell, build or repair defences, research tech.
2. **Fast-forward:** days tick automatically. It **auto-stops** when:
   - a crop is ready to harvest
   - a market event fires (big price move)
   - a wave warning appears
   - a wave arrives
3. **Wave (if one is due):** an auto-battle plays for about 20–30 s. The player can only press panic buttons.
4. Results summary (what was lost and why), then auto-save, then back to Plan.

The player can also stop fast-forward manually at any time.

## Systems

### Time
- One tick = one day. The fast-forward speed is a setting.
- A whole run is roughly a few evenings of play, e.g. 60–120 in-game days to a typical win. Final numbers are tuned in balancing.

### Farm
- Plots live on the map grid (see *Map and placement*). It starts with a small cleared area, and clearing more tiles expands it. Tech makes clearing cheaper.
- Plot states: empty → planted (crop, growth progress) → ready → (harvested | rotted if left too long | eaten by aliens).
- MVP skips the plough, fertilise and cultivate steps. Planting goes straight onto an empty plot. Those steps are reserved for future mini-games.
- Buildings: farmhouse (lose condition), silo (storage capacity), defence structures.

### Crops (MVP: 3–5)
Each crop has a seed cost, grow days, yield, base sell price, spoil rate in storage, and an **alien attraction** value. High-value exotic crops attract nastier waves.

### Storage
- The silo caps the total stored units. Stored crops spoil at their spoil rate.
- This makes "hold for a better price" a real gamble.

### Market
- Each tradeable good has a price that follows a **seeded random walk with mean reversion** around its base price.
- **Events** (shown in a news ticker) apply temporary shocks, e.g. "Blight on Kepler-9: grain +40% for 5 days".
- A buy/sell spread, so flipping instantly loses money.
- Goods: crops (sell), seeds, defence parts, repair kits (buy).
- MVP has no price history chart. A small up/down arrow plus the last-change percentage is enough. A forecast terminal is a tech unlock.

### Aliens and waves
- Waves come on a schedule that tightens over time, with a **warning N days ahead** (e.g. 3) showing size and types.
- MVP types:
  - **Grunt:** ground unit, blocked by fences, goes for crops.
  - **Flyer:** ignores fences, can only be hit by drones/anti-air.
  - **Raider:** goes for the silo (destroys stored goods).
- Wave strength scales with day number and with the farm's total alien attraction.

### Defences
- **Fence:** has HP, blocks or slows ground units.
- **Turret:** damage + range, ground targets.
- **Drone:** anti-flyer.
- Damaged defences need paid repairs during Plan.
- **Panic buttons** during a wave, each costing money: *Flare* (one group retreats) and *Call neighbour* (temporary extra defence). These are limited uses per wave.

### Map and placement (player decision: grow-the-wall, Factorio-style)
- The world is a **tile grid larger than the farm**, e.g. 16×16, with a cleared starting area, e.g. 4×4, in the middle. Tile kinds: wild, cleared, plot, structure (fence/turret/drone pad/building).
- **Expanding the farm** means paying to clear wild tiles, which can then become plots.
- **Defences can go on any cleared tile.** The normal play is a perimeter wall around the farm. As the farm grows, the player builds a new wall further out, and old walls and turrets can stay inside among the fields. Nothing forces the ring shape.
- Aliens spawn at the map edges and move tile by tile toward targets (crops, silo, farmhouse) using simple grid pathfinding (BFS/A*). Fences block ground units, which then chew through them. Flyers move in straight lines, ignoring fences. Turrets and drones shoot within range.
- MVP: a fixed map size, with clearing and placement in Plan phase only, and one tile per structure. Moving or demolishing structures returns a partial refund.

### Battle
- It is **resolved by the pure core** as a deterministic, seeded simulation. The UI only animates the result, in real time or step by step.
- Aliens that get through eat crops plot by plot and damage buildings. The farmer auto-fights leakers slowly.
- The results screen lists losses with their cause (e.g. "3 flyers, no drones: 4 plots eaten").

### Lose / win
- **Lose:** the farmhouse is destroyed, **or** the player is bankrupt: no cash, nothing sellable, nothing growing that can be harvested before bankruptcy matters. The exact bankruptcy rule is left to the builder, but it must be unambiguous and shown to the player.
- **Win:** buy the off-planet ticket from the Colony Company (a large fixed price, gated behind one tech node).

### Tech tree (MVP: about 10–15 nodes, 3 branches)
- **Farming:** better seeds, irrigation (faster growth), exotic crops, bigger farm.
- **Defence:** turret upgrades, drones, reinforced fences, auto-repair.
- **Trade:** forecast terminal (shows the next-day trend), bigger silo, lower market fees, the ticket.
- Paid with cash. Some nodes require earlier ones.

### Score and leaderboard
- Score = based on days to escape (fewer is better) and leftover cash. The exact formula is the builder's call.
- The local top-10 is stored in localStorage. A lost run records "survived N days".

### Save
- Auto-save after every Plan → wave cycle and on any Plan-phase action. Use one save slot plus the leaderboard.
- The save holds the full game state including the RNG seed and state, versioned (`saveVersion`) for future migrations.

## Architecture (decided)

```
src/
  core/        pure TS, no DOM, no timers
    config.ts  all tunable numbers in one place
    rng.ts     seeded PRNG (state stored in the save)
    state.ts   GameState type
    actions.ts player actions (plant, sell, build...)
    tick.ts    advance one day → events
    market.ts  farm.ts  waves.ts  battle.ts  tech.ts  score.ts
    save.ts    serialise/deserialise + version
  ui/          DOM rendering + input, plain TS, no framework
  view/        farm view behind an interface (CSS grid now, Pixi later)
  minigames/   (empty) MiniGame interface only
```

- Core API shape: `apply(state, action) → state` and `tick(state) → { state, events }`. The UI never mutates the state directly.
- The same seed + same actions = the same game. This is needed for tests and for reproducing balance bugs.
- **Mini-game slot:** `interface MiniGame { run(task): Promise<{ quality: number /*0..1*/ }> }`. Skipping gives quality 0.5. A bonus scales up to about +20% yield. Mini-games are never required to win. MVP ships only the interface.

## Dev workflow (decided)

- Process: superpowers flow (design → plan → subagent-driven development with TDD → review → verification). Add only Matt Pocock's `git-guardrails-claude-code` hook on top. Don't install other skill packs.
- `CLAUDE.md` under 60 lines: only the gotchas, commands and pointers to this doc.
- One `npm run check` = `tsc --noEmit` + ESLint + Vitest + Playwright smoke test (plays one full Plan → fast-forward → wave cycle). Quiet output: pass/fail plus only the failures.
- Subagents start fresh per task and get only the task text plus the relevant files. Models: planning/review on the strongest model, implementation on Sonnet, check-running on Haiku.
- `/clear` between plan tasks, with a short handoff file (goal, changed files, decisions, next step).
- No MCP servers configured in the repo.
- Every task is small, with its own tests. Core logic gets thorough unit tests.
- UAT: the player tests a deployed preview build on a phone. That's the only manual gate.

## Calls made after builder review (author's calls, player may override)

- **Battle is stepwise:** `battleStep(state) → state`, one sim tick per call. Panic buttons are actions applied at the current tick, and the sim continues from there. The UI calls the steps on a timer and animates them.
- **Mid-wave close:** a save is written at wave start (seed + state). If the tab closes mid-wave, on resume the battle fast-resolves from that save with no further panic presses, and the result is applied. No re-roll is possible.
- **No offline time.** Days pass only during in-game fast-forward.
- **Market has no player price impact.** Each good gets an independent random walk plus events. No supply/demand model.

## Left to the builder

- All balancing numbers (start cash, prices, grow times, wave curve, ticket price). Keep them in `config.ts`.
- MVP visuals: emoji or simple CSS shapes are fine. A dark sci-fi palette fits the corp theme, but polish comes later.
- Names of crops, aliens, events and the planet. Keep the tone light and "simple folks in space".
- The exact score formula and bankruptcy rule, within the rules above.
- Lint config, test layout, CI (if any).

## Later (post-MVP, not to be built now)

- Animations via PixiJS in the view slot.
- A galactic-corp themed UI: corp branding, news broadcasts, contracts.
- Mini-games: plough, fertilise, cultivate, relaxing watering.
- An online leaderboard (needs a small backend).
- Sound.
- A distance-based economy. Goods need transporting, so nearby planets and stations react more to the player's output, for example flooding the local station with grain lowers its price. To keep this possible, the market module should key prices by `marketId` (MVP: a single market), so more markets can be added later.

## Addendum 2026-11-29: UAT round 2 (player-approved)

### Market fixes
- Harvested crops are **sell-only**. Only seeds, parts and kits can be bought.
- The Market tab is grouped into **In transit**, **Seeds**, **Parts** and **Produce (sell)**.
- The tile sheet becomes an **inline action panel under the map**. The tapped tile is highlighted. If the player holds crops but no seeds, an empty tile explains "Buy seeds to plant".

### Deliveries
- Bought goods are delivered by suppliers at different distances (names are placeholders):

  | Supplier | Days | Price × |
  |---|---|---|
  | Kepler Depot | 1 | 1.2 |
  | Orbital Exchange | 3 | 1.0 |
  | Core Worlds | 6 | 0.8 |

- Before buying, each buyable row shows every supplier's unit price and arrival day. The confirm step names the supplier, the total and "arrives day N".
- Cash is paid at order time. The order joins an **In transit** list, and its units count against storage from order time (reserved).
- Orders arrive at the start of their arrival day, during the day tick. A `delivery` event fires, and fast-forward stops on it. Goods always land, even if storage is now over capacity because the silo was destroyed; further buys are blocked until there's room again.
- Selling stays instant to the local depot. Sale shipping is left for the future multi-market economy.
- Save version 2, with a v1 → v2 migration (`orders: []`), so existing saves keep working.

Time advances one day per press (Next day); multi-day fast-forward removed from the UI at player request.
