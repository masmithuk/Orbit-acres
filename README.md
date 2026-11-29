# Orbit Acres

A browser trading/farming game. You are a space farmer stranded on an alien world: grow crops, trade them on a fluctuating market, build defences, and survive waves of aliens until you can afford a ticket home. TypeScript + Vite; no backend, saves live in `localStorage`.

## Commands

- `npm i` - install dependencies
- `npm run dev` - dev server
- `npm run check` - typecheck, lint, unit tests, e2e smoke; ends `CHECK PASS` or `CHECK FAIL`
- `npm run build` - typecheck and build a static site into `dist/` (relative paths, host it anywhere)

e2e uses `/usr/bin/google-chrome` if present, otherwise Playwright's chromium (`npx playwright install chromium`).

## How to play

- Tap a tile to act on it: clear wild land, plant, harvest, build, demolish.
- Market tab: buy seeds and parts, sell harvests. Prices drift daily and react to events.
- Tech tab: research upgrades. Log tab: recent events.
- Next day ▶ advances time by exactly one day (disabled during a wave). Watch the HUD for the next wave and its preview.
- During a wave, use the battle bar to call a flare or a neighbour, or toggle x1/x2 speed. Check the results, then continue.
- Damaged structures need repair kits (Market tab, then tap the structure) during the Plan phase.
- Lose if you go bankrupt (cash below a seed with nothing planted at day end) or the farmhouse falls; win by buying the ticket home. Your progress autosaves; use Continue on the start screen. Saves are checksummed to discourage editing; this is a deterrent, not security.
